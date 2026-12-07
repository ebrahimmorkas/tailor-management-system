import fabricStockService from '../services/fabricStockService.js';
import fabricMasterService from '../services/fabricMasterService.js';
import recordImagesService from '../services/common/recordImagesService.js';
import { formatStock } from './fabricMasterController.js';
import { STOCK_REASON_LABELS } from '../models/FabricStockEntry.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Every Fabric Stock route already requires Fabric Master fully on for the
// vendor (routes/fabricStockRoutes.js), so stock is always tracked here.
const stockContextOf = (req, lowStockThreshold) => {
    try {
        return {
            tracked: true,
            offeredSizes: new Set(fabricMasterService.getRollSizes(req.companySettingsData)),
            lowStockThreshold
        };
    } catch (err) {
        throw err;
    }
};

const formatStockFabric = (fabric, stockContext) => {
    try {
        return {
            _id: common.encodeId(fabric._id),
            name: fabric.name,
            code: fabric.code,
            precedence: fabric.precedence,
            status: fabric.status,
            // The main image only (the list is a stock screen).
            image: recordImagesService.formatImages(fabric.images)[0] || null,
            ...formatStock(fabric, stockContext),
            updatedAt: fabric.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

const formatRoll = (roll, offeredSizes) => {
    try {
        return {
            _id: common.encodeId(roll._id),
            rollNumber: roll.rollNumber,
            rollSize: roll.rollSize,
            remainingMeters: roll.remainingMeters,
            state: roll.remainingMeters <= 0 ? 'finished' : roll.remainingMeters >= roll.rollSize ? 'full' : 'open',
            isOffered: offeredSizes.has(roll.rollSize),
            receivedAt: roll.createdAt,
            updatedAt: roll.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

// Opening / increase lines are new full rolls - sent grouped by size
// ("5 x 30 m, #12-#16") instead of one line per roll.
const groupNewRolls = (lines) => {
    try {
        const groups = new Map();
        for (const line of lines) {
            const group = groups.get(line.rollSize) || { rollSize: line.rollSize, count: 0, fromNumber: line.rollNumber, toNumber: line.rollNumber };
            group.count += 1;
            group.fromNumber = Math.min(group.fromNumber, line.rollNumber);
            group.toNumber = Math.max(group.toNumber, line.rollNumber);
            groups.set(line.rollSize, group);
        }
        return [...groups.values()].sort((a, b) => a.rollSize - b.rollSize);
    } catch (err) {
        throw err;
    }
};

const formatEntry = (entry) => {
    try {
        const addsRolls = entry.type === 'opening' || entry.type === 'increase';
        return {
            _id: common.encodeId(entry._id),
            fabricId: common.encodeId(entry.fabricId),
            fabricName: entry.fabricName,
            fabricCode: entry.fabricCode,
            type: entry.type,
            reason: entry.reason,
            reasonLabel: entry.reason ? STOCK_REASON_LABELS[entry.reason] : null,
            note: entry.note,
            // Cut for an order: its number (the entry's reason is usedForOrder).
            orderNumber: entry.orderNumber ?? null,
            entryDate: entry.entryDate,
            recordedAt: entry.createdAt,
            userName: entry.userName ?? null,
            metersChange: entry.metersChange,
            before: entry.before,
            after: entry.after,
            rollsChanged: entry.lines.length,
            newRolls: addsRolls ? groupNewRolls(entry.lines) : [],
            lines: addsRolls ? [] : entry.lines.map(({ rollNumber, rollSize, metersBefore, metersAfter }) => ({ rollNumber, rollSize, metersBefore, metersAfter }))
        };
    } catch (err) {
        throw err;
    }
};

const getStock = async (req, res) => {
    try {
        const result = await fabricStockService.fetchStockList(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { fabrics, pagination, overview, lowStockThreshold } = result.meta;
        const stockContext = stockContextOf(req, lowStockThreshold);
        return common.sendSuccess(res, result.statusCode, result.message, {
            fabrics: fabrics.map((fabric) => formatStockFabric(fabric, stockContext)),
            pagination,
            overview,
            lowStockThreshold,
            // The sizes new rolls can be brought in as, smallest first.
            rollSizes: fabricMasterService.getRollSizes(req.companySettingsData),
            reasons: {
                increase: ['purchase', 'returned'].map((value) => ({ value, label: STOCK_REASON_LABELS[value] })),
                decrease: ['usedForOrder', 'damaged', 'returnedToSupplier', 'other'].map((value) => ({ value, label: STOCK_REASON_LABELS[value] }))
            }
        });
    } catch (error) {
        logger.logException('fabricStockController: getStock - Exception while fetching fabric stock', { error });
    }
};

const getRolls = async (req, res) => {
    try {
        const fabricId = common.tryDecodeId(req.params.id);
        if (!fabricId) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        const result = await fabricStockService.fetchFabricRolls(req.vendorId, fabricId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const stockContext = stockContextOf(req, fabricStockService.resolveLowStockThreshold(req.companyMasterData));
        return common.sendSuccess(res, result.statusCode, result.message, {
            fabric: formatStockFabric(result.meta.fabric, stockContext),
            rolls: result.meta.rolls.map((roll) => formatRoll(roll, stockContext.offeredSizes))
        });
    } catch (error) {
        logger.logException('fabricStockController: getRolls - Exception while fetching rolls', { error });
    }
};

// Decodes every lines[].rollId; null when one is not a valid id.
const decodeLines = (lines) => {
    try {
        const decoded = lines.map((line) => ({ ...line, rollId: common.tryDecodeId(line.rollId) }));
        return decoded.every((line) => line.rollId) ? decoded : null;
    } catch (err) {
        throw err;
    }
};

// Factory for the three stock changes. kind: 'increase' | 'decrease' | 'adjust'.
const changeStock = (kind) => async (req, res) => {
    try {
        const fabricId = common.tryDecodeId(req.params.id);
        if (!fabricId) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        let result;
        if (kind === 'increase') {
            result = await fabricStockService.increaseStock(req.vendorId, fabricId, req.body, req.user._id, req.companySettingsData);
        } else {
            const lines = decodeLines(req.body.lines);
            if (!lines) {
                return common.sendError(res, 400, 'A roll id is invalid. Please reload and try again.');
            }
            result = kind === 'decrease'
                ? await fabricStockService.decreaseStock(req.vendorId, fabricId, { ...req.body, lines }, req.user._id)
                : await fabricStockService.adjustStock(req.vendorId, fabricId, { ...req.body, lines }, req.user._id);
        }
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const stockContext = stockContextOf(req, fabricStockService.resolveLowStockThreshold(req.companyMasterData));
        const { summary, entry } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            entry: formatEntry({ ...entry, userName: req.authUser?.name ?? null }),
            ...formatStock(summary, stockContext)
        });
    } catch (error) {
        logger.logException(`fabricStockController: changeStock(${kind}) - Exception while changing stock`, { error });
    }
};

const getStockHistory = async (req, res) => {
    try {
        const query = { ...req.query };
        for (const field of ['fabricId', 'userId']) {
            if (query[field] === undefined) continue;
            query[field] = common.tryDecodeId(query[field]);
            if (!query[field]) {
                return common.sendError(res, 400, `Invalid ${field === 'fabricId' ? 'fabric' : 'user'} id.`);
            }
        }
        const result = await fabricStockService.fetchHistory(req.vendorId, query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            entries: result.meta.entries.map(formatEntry),
            pagination: result.meta.pagination
        });
    } catch (error) {
        logger.logException('fabricStockController: getStockHistory - Exception while fetching stock history', { error });
    }
};

const getStockHistoryUsers = async (req, res) => {
    try {
        const result = await fabricStockService.fetchHistoryUsers(req.vendorId);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            users: result.meta.users.map((user) => ({ _id: common.encodeId(user._id), name: user.name }))
        });
    } catch (error) {
        logger.logException('fabricStockController: getStockHistoryUsers - Exception while fetching users', { error });
    }
};

export default {
    getStock,
    getRolls,
    increaseStock: changeStock('increase'),
    decreaseStock: changeStock('decrease'),
    adjustStock: changeStock('adjust'),
    getStockHistory,
    getStockHistoryUsers
};
