import mongoose from 'mongoose';
import FabricMaster from '../models/FabricMaster.js';
import FabricRoll from '../models/FabricRoll.js';
import FabricStockEntry, { STOCK_REASON_LABELS, STOCK_OPENING_ROLLS_TOTAL_MAX } from '../models/FabricStockEntry.js';
import User from '../models/User.js';
import precedenceService, { LIVE_STATUSES, BUSY_MESSAGE, settle } from './common/precedenceService.js';
import companySettingsService from './companySettingsService.js';
import common from '../utils/common.js';

/*
|--------------------------------------------------------------------------
| FABRIC STOCK
|--------------------------------------------------------------------------
| Every roll of a fabric is a FabricRoll with the meters left in it. Every
| change is one FabricStockEntry (the audit trail, never edited):
|   opening    - full rolls entered with a new fabric (createOpeningStock)
|   increase   - full rolls brought in (one of the vendor's roll sizes)
|   decrease   - meters cut from rolls / whole rolls taken out
|   adjustment - rolls' remaining meters set to a counted value
| After each change the fabric's summary (FabricMaster.stock, totalRolls,
| totalMeters) is worked out again from its rolls. Every change to one
| fabric's rolls runs under that fabric's lock, so two changes can never
| cut the same meters twice.
*/

const ENTRY_PROJECTION = {
    fabricId: 1, fabricName: 1, fabricCode: 1, type: 1, reason: 1, note: 1, entryDate: 1,
    lines: 1, metersChange: 1, before: 1, after: 1, orderNumber: 1, createdBy: 1, createdAt: 1
};
const ROLL_PROJECTION = { rollNumber: 1, rollSize: 1, remainingMeters: 1, createdAt: 1, updatedAt: 1 };
const FABRIC_PROJECTION = {
    name: 1, code: 1, precedence: 1, images: 1, status: 1, stock: 1, totalRolls: 1, totalMeters: 1, updatedAt: 1
};
// Used-up rolls shown with "show used-up rolls" (newest first) - the rolls
// in stock are always all shown.
const FINISHED_ROLLS_SHOWN_MAX = 200;
// Float noise allowed when comparing meters (26.5 - 3.5 style arithmetic).
const EPSILON = 1e-6;

const STOCK_SORTS = {
    precedence: { precedence: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    stockAsc: { totalMeters: 1, _id: 1 },
    stockDesc: { totalMeters: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

const round2 = (value) => {
    try {
        return Math.round(value * 100) / 100;
    } catch (err) {
        throw err;
    }
};

const escapeRegex = (text) => {
    try {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.fabricLowStockThresholdMeters: a fabric whose total meters
// are below it is "low". null / 0 / missing = no warning.
const resolveLowStockThreshold = (companyMasterData) => {
    try {
        const value = Number(companyMasterData?.fabricLowStockThresholdMeters);
        return Number.isFinite(value) && value > 0 ? value : null;
    } catch (err) {
        throw err;
    }
};

const isLowStock = (totalMeters, threshold) => {
    try {
        return threshold !== null && typeof totalMeters === 'number' && totalMeters < threshold;
    } catch (err) {
        throw err;
    }
};

// Runs fn under this fabric's stock lock; a lock that stayed busy gets a
// stock-specific message.
const withFabricLock = async (vendorId, fabricId, fn) => {
    try {
        const result = await precedenceService.withScopeLocks(vendorId, [{ Model: FabricRoll, scope: { fabricId: String(fabricId) } }], fn);
        if (!result.isSuccess && result.statusCode === 409 && result.message === BUSY_MESSAGE) {
            return common.returnResult(false, 409, 'The stock of this fabric is being changed by another request. Please try again in a moment.');
        }
        return result;
    } catch (err) {
        throw err;
    }
};

// One live (active / inactive) fabric of this vendor, or null.
const findLiveFabric = async (vendorId, fabricId, projection = FABRIC_PROJECTION) => {
    try {
        if (!common.validateObjectId(fabricId).valid) return null;
        return await FabricMaster.findOne({ _id: fabricId, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

/**
 * The fabric's stock worked out from its rolls in stock:
 * { stock: [{ rollSize, rolls, fullRolls, meters }] (smallest size first), totalRolls, totalMeters }
 */
const computeSummary = async (vendorId, fabricId) => {
    try {
        const groups = await FabricRoll.aggregate([
            { $match: { vendorId: new mongoose.Types.ObjectId(String(vendorId)), fabricId: new mongoose.Types.ObjectId(String(fabricId)), status: 'A', remainingMeters: { $gt: 0 } } },
            {
                $group: {
                    _id: '$rollSize',
                    rolls: { $sum: 1 },
                    fullRolls: { $sum: { $cond: [{ $gte: ['$remainingMeters', '$rollSize'] }, 1, 0] } },
                    meters: { $sum: '$remainingMeters' }
                }
            },
            { $sort: { _id: 1 } }
        ]);
        const stock = groups.map((group) => ({ rollSize: group._id, rolls: group.rolls, fullRolls: group.fullRolls, meters: round2(group.meters) }));
        return {
            stock,
            totalRolls: stock.reduce((sum, row) => sum + row.rolls, 0),
            totalMeters: round2(stock.reduce((sum, row) => sum + row.meters, 0))
        };
    } catch (err) {
        throw err;
    }
};

const saveSummary = async (vendorId, fabricId, summary, userId) => {
    try {
        await FabricMaster.updateOne(
            { _id: fabricId, vendorId },
            { $set: { stock: summary.stock, totalRolls: summary.totalRolls, totalMeters: summary.totalMeters, updatedBy: userId || null } }
        );
    } catch (err) {
        throw err;
    }
};

const totalsOf = (summaryOrFabric) => {
    try {
        return { meters: round2(summaryOrFabric.totalMeters || 0), rolls: summaryOrFabric.totalRolls || 0 };
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Opening stock (a new fabric) - called by fabricMasterService.createFabric
// BEFORE the fabric itself is saved (fabricId is generated up front). If the
// fabric is then not saved, discardOpeningStock removes these again.
// ---------------------------------------------------------------------------

/**
 * @param {Array<{ rollSize, rolls }>} rows - already checked against the vendor's roll sizes
 * @returns returnResult - meta { summary, lastRollNumber } (the fabric's starting values)
 */
const createOpeningStock = async ({ vendorId, fabricId, fabricName, fabricCode, rows, userId }) => {
    try {
        const counted = rows.filter((row) => row.rolls > 0);
        const empty = { stock: [], totalRolls: 0, totalMeters: 0 };
        if (counted.length === 0) return common.returnResult(true, 200, 'No opening stock', { summary: empty, lastRollNumber: 0 });

        const totalRolls = counted.reduce((sum, row) => sum + row.rolls, 0);
        if (totalRolls > STOCK_OPENING_ROLLS_TOTAL_MAX) {
            return common.returnResult(false, 400, `Opening stock can have at most ${STOCK_OPENING_ROLLS_TOTAL_MAX} rolls in all. Enter the rest from Fabric Stock afterwards.`);
        }

        const now = new Date();
        const entryId = new mongoose.Types.ObjectId();
        const rolls = [];
        let rollNumber = 0;
        for (const row of counted) {
            for (let i = 0; i < row.rolls; i += 1) {
                rollNumber += 1;
                rolls.push({
                    _id: new mongoose.Types.ObjectId(),
                    vendorId,
                    fabricId,
                    rollNumber,
                    rollSize: row.rollSize,
                    remainingMeters: row.rollSize,
                    receivedEntryId: entryId,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                });
            }
        }

        const summary = {
            stock: counted.map((row) => ({ rollSize: row.rollSize, rolls: row.rolls, fullRolls: row.rolls, meters: round2(row.rollSize * row.rolls) })),
            totalRolls,
            totalMeters: round2(counted.reduce((sum, row) => sum + row.rollSize * row.rolls, 0))
        };

        await FabricRoll.insertMany(rolls, { ordered: true });
        await FabricStockEntry.create({
            _id: entryId,
            vendorId,
            fabricId,
            fabricName,
            fabricCode,
            type: 'opening',
            reason: null,
            note: null,
            entryDate: now,
            lines: rolls.map((roll) => ({ rollId: roll._id, rollNumber: roll.rollNumber, rollSize: roll.rollSize, metersBefore: 0, metersAfter: roll.rollSize })),
            metersChange: summary.totalMeters,
            before: { meters: 0, rolls: 0 },
            after: { meters: summary.totalMeters, rolls: totalRolls },
            status: 'A',
            createdBy: userId || null,
            activeMarkedBy: userId || null,
            activeMarkedDate: now
        });
        return common.returnResult(true, 201, 'Opening stock recorded', { summary, lastRollNumber: rollNumber });
    } catch (err) {
        throw err;
    }
};

// The fabric was not saved after all: its opening rolls / entry never
// became visible, so they are removed outright.
const discardOpeningStock = async (vendorId, fabricId) => {
    try {
        await Promise.all([
            FabricRoll.deleteMany({ vendorId, fabricId }),
            FabricStockEntry.deleteMany({ vendorId, fabricId })
        ]);
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

/**
 * The stock list (one row per fabric) + the summary cards.
 * @param {Object} query - validated listStockQuerySchema
 * @returns returnResult - meta { fabrics, pagination, overview: { fabrics, totalMeters, lowStock }, lowStockThreshold }
 */
const fetchStockList = async (vendorId, companyMasterData, { page, limit, search, status, lowStock, sortBy }) => {
    try {
        const threshold = resolveLowStockThreshold(companyMasterData);
        const filter = {};
        if (search) {
            const pattern = escapeRegex(search);
            filter.$or = [
                { nameKey: { $regex: pattern.toLowerCase() } },
                { codeKey: { $regex: pattern.toUpperCase() } }
            ];
        }
        if (lowStock) {
            // No threshold set = nothing is low.
            filter.totalMeters = threshold === null ? { $lt: 0 } : { $lt: threshold };
        }

        const [listResult, overviewRows] = await Promise.all([
            common.getDocuments(FabricMaster, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: STOCK_SORTS[sortBy] || STOCK_SORTS.precedence,
                select: FABRIC_PROJECTION,
                page,
                limit
            }),
            FabricMaster.aggregate([
                { $match: { vendorId: new mongoose.Types.ObjectId(String(vendorId)), status: { $in: LIVE_STATUSES } } },
                {
                    $group: {
                        _id: null,
                        fabrics: { $sum: 1 },
                        totalMeters: { $sum: { $ifNull: ['$totalMeters', 0] } },
                        lowStock: threshold === null ? { $sum: 0 } : { $sum: { $cond: [{ $lt: [{ $ifNull: ['$totalMeters', 0] }, threshold] }, 1, 0] } }
                    }
                }
            ])
        ]);
        if (!listResult.isSuccess) return listResult;

        const overview = overviewRows[0] || { fabrics: 0, totalMeters: 0, lowStock: 0 };
        const { documents, total } = listResult.meta;
        return common.returnResult(true, 200, 'Fabric stock fetched successfully', {
            fabrics: documents.map((fabric) => ({ ...fabric, isLowStock: isLowStock(fabric.totalMeters, threshold) })),
            pagination: {
                total,
                page: listResult.meta.page,
                limit: listResult.meta.limit,
                totalPages: Math.max(Math.ceil(total / listResult.meta.limit), 1)
            },
            overview: { fabrics: overview.fabrics, totalMeters: round2(overview.totalMeters), lowStock: overview.lowStock },
            lowStockThreshold: threshold
        });
    } catch (err) {
        throw err;
    }
};

/**
 * One fabric's rolls: every roll in stock, plus (includeFinished) the most
 * recent used-up ones. Smallest size first, then by number.
 * @returns returnResult - meta { fabric, rolls }
 */
const fetchFabricRolls = async (vendorId, fabricId, companyMasterData, { includeFinished }) => {
    try {
        const fabric = await findLiveFabric(vendorId, fabricId);
        if (!fabric) return common.returnResult(false, 404, 'Fabric not found.');

        const base = { vendorId, fabricId, status: 'A' };
        const [inStock, finished] = await Promise.all([
            FabricRoll.find({ ...base, remainingMeters: { $gt: 0 } }, ROLL_PROJECTION).sort({ rollSize: 1, rollNumber: 1 }).lean(),
            includeFinished
                ? FabricRoll.find({ ...base, remainingMeters: 0 }, ROLL_PROJECTION).sort({ updatedAt: -1 }).limit(FINISHED_ROLLS_SHOWN_MAX).lean()
                : []
        ]);
        const rolls = [...inStock, ...finished.sort((a, b) => a.rollSize - b.rollSize || a.rollNumber - b.rollNumber)];
        const threshold = resolveLowStockThreshold(companyMasterData);
        return common.returnResult(true, 200, 'Rolls fetched successfully', {
            fabric: { ...fabric, isLowStock: isLowStock(fabric.totalMeters, threshold) },
            rolls
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Changing stock
// ---------------------------------------------------------------------------

// Saves the entry; if that fails the roll changes made for it are undone
// (undo()), so rolls never change without a history line.
const recordEntry = async (entry, undo) => {
    try {
        const outcome = await settle(FabricStockEntry.create(entry));
        if (outcome.error) {
            await undo();
            throw outcome.error;
        }
        return outcome.value;
    } catch (err) {
        throw err;
    }
};

const entryBase = (vendorId, fabric, userId, { type, reason, note, entryDate }) => {
    try {
        const now = new Date();
        return {
            _id: new mongoose.Types.ObjectId(),
            vendorId,
            fabricId: fabric._id,
            fabricName: fabric.name,
            fabricCode: fabric.code,
            type,
            reason: reason || null,
            note: note || null,
            entryDate: entryDate || now,
            status: 'A',
            createdBy: userId || null,
            activeMarkedBy: userId || null,
            activeMarkedDate: now
        };
    } catch (err) {
        throw err;
    }
};

/**
 * Increase: `rolls` FULL rolls of `rollSize` (must be one of the vendor's
 * roll sizes now - a removed size can't be brought in).
 * @returns returnResult - meta { entry, summary }
 */
const increaseStock = async (vendorId, fabricId, { rollSize, rolls, reason, note, entryDate }, userId, companySettingsData) => {
    try {
        const offered = companySettingsService.resolveFabricRollSizes(companySettingsData);
        if (!offered.includes(rollSize)) {
            return common.returnResult(false, 400, offered.length === 0
                ? 'Add roll sizes in Company Settings before adding stock.'
                : `${rollSize} m is not one of your roll sizes. Pick a size from the list (set in Company Settings).`);
        }

        return await withFabricLock(vendorId, fabricId, async () => {
            try {
                const fabric = await findLiveFabric(vendorId, fabricId);
                if (!fabric) return common.returnResult(false, 404, 'Fabric not found.');

                // Reserve the roll numbers (never reused, even if this fails).
                const counter = await FabricMaster.findOneAndUpdate(
                    { _id: fabricId, vendorId },
                    { $inc: { lastRollNumber: rolls } },
                    { projection: { lastRollNumber: 1 }, returnDocument: 'after', lean: true }
                );
                const firstNumber = counter.lastRollNumber - rolls + 1;
                const entry = entryBase(vendorId, fabric, userId, { type: 'increase', reason, note, entryDate });
                const now = new Date();
                const newRolls = Array.from({ length: rolls }, (unused, i) => ({
                    _id: new mongoose.Types.ObjectId(),
                    vendorId,
                    fabricId: fabric._id,
                    rollNumber: firstNumber + i,
                    rollSize,
                    remainingMeters: rollSize,
                    receivedEntryId: entry._id,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));

                const before = totalsOf(fabric);
                await FabricRoll.insertMany(newRolls, { ordered: true });
                const summary = await computeSummary(vendorId, fabricId);
                const saved = await recordEntry({
                    ...entry,
                    lines: newRolls.map((roll) => ({ rollId: roll._id, rollNumber: roll.rollNumber, rollSize, metersBefore: 0, metersAfter: rollSize })),
                    metersChange: round2(rollSize * rolls),
                    before,
                    after: totalsOf(summary)
                }, () => FabricRoll.deleteMany({ _id: { $in: newRolls.map((roll) => roll._id) } }));
                await saveSummary(vendorId, fabricId, summary, userId);

                return common.returnResult(true, 201, `${rolls} roll(s) of ${rollSize} m added`, { entry: saved.toObject(), summary });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Sets each roll's remaining meters from -> to, only where it still has
// `from` (so a roll changed meanwhile is never overwritten).
const setRollMeters = (vendorId, fabricId, userId, pairs) => FabricRoll.bulkWrite(pairs.map(({ id, from, to }) => ({
    updateOne: {
        filter: { _id: id, vendorId, fabricId, remainingMeters: from },
        update: { $set: { remainingMeters: to, updatedBy: userId || null } }
    }
})), { ordered: true });

/**
 * Writes roll changes + their history entry + the fabric's new summary. The
 * caller holds the fabric's lock and has checked every change.
 * @param {Array<{ roll, metersAfter }>} changes - only rolls that change
 * @returns returnResult - meta { entry, summary, undo } - undo() puts the
 *   rolls back, removes the entry and the summary goes back too (for a
 *   change whose order was then not saved)
 */
const applyRollChanges = async (vendorId, fabric, userId, entryFields, changes) => {
    try {
        const fabricId = fabric._id;
        const forward = changes.map(({ roll, metersAfter }) => ({ id: roll._id, from: roll.remainingMeters, to: metersAfter }));
        const backward = forward.map(({ id, from, to }) => ({ id, from: to, to: from }));

        const written = await setRollMeters(vendorId, fabricId, userId, forward);
        if (written.modifiedCount !== changes.length) {
            // Changed outside the lock meanwhile (should never happen): put back what was written.
            await setRollMeters(vendorId, fabricId, userId, backward);
            return common.returnResult(false, 409, 'These rolls were changed meanwhile. Please reload and try again.');
        }

        const before = totalsOf(fabric);
        const summary = await computeSummary(vendorId, fabricId);
        const { orderId = null, orderNumber = null, ...fields } = entryFields;
        const saved = await recordEntry({
            ...entryBase(vendorId, fabric, userId, fields),
            orderId,
            orderNumber,
            lines: changes.map(({ roll, metersAfter }) => ({
                rollId: roll._id, rollNumber: roll.rollNumber, rollSize: roll.rollSize, metersBefore: roll.remainingMeters, metersAfter
            })),
            metersChange: round2(changes.reduce((sum, { roll, metersAfter }) => sum + metersAfter - roll.remainingMeters, 0)),
            before,
            after: totalsOf(summary)
        }, () => setRollMeters(vendorId, fabricId, userId, backward));
        await saveSummary(vendorId, fabricId, summary, userId);

        const undo = async () => {
            try {
                await setRollMeters(vendorId, fabricId, userId, backward);
                await FabricStockEntry.deleteOne({ _id: saved._id, vendorId });
                await saveSummary(vendorId, fabricId, await computeSummary(vendorId, fabricId), userId);
            } catch (err) {
                throw err;
            }
        };
        return common.returnResult(true, 200, 'Stock updated', { entry: saved.toObject(), summary, undo });
    } catch (err) {
        throw err;
    }
};

/**
 * Sets the remaining meters of the given rolls (decrease / adjustment).
 * computeAfter(roll, line) => { meters } | { error } - worked out per roll
 * against the roll as it is now, under the lock.
 */
const changeRolls = async (vendorId, fabricId, userId, entryFields, lines, computeAfter) => {
    try {
        return await withFabricLock(vendorId, fabricId, async () => {
            try {
                const fabric = await findLiveFabric(vendorId, fabricId);
                if (!fabric) return common.returnResult(false, 404, 'Fabric not found.');

                const ids = lines.map((line) => line.rollId);
                const rolls = await FabricRoll.find({ _id: { $in: ids }, vendorId, fabricId, status: 'A' }, ROLL_PROJECTION).lean();
                if (rolls.length !== ids.length) {
                    return common.returnResult(false, 409, 'Some of these rolls no longer exist or belong to another fabric. Please reload and try again.');
                }
                const rollsById = new Map(rolls.map((roll) => [String(roll._id), roll]));

                const changes = [];
                for (const line of lines) {
                    const roll = rollsById.get(String(line.rollId));
                    const after = computeAfter(roll, line);
                    if (after.error) return common.returnResult(false, 400, after.error);
                    if (Math.abs(after.meters - roll.remainingMeters) > EPSILON) {
                        changes.push({ roll, metersAfter: round2(after.meters) });
                    }
                }
                if (changes.length === 0) {
                    return common.returnResult(false, 400, 'Nothing changed - every roll already has these meters.');
                }

                const result = await applyRollChanges(vendorId, fabric, userId, entryFields, changes);
                if (!result.isSuccess) return result;
                return common.returnResult(true, 200, 'Stock updated', { entry: result.meta.entry, summary: result.meta.summary });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Orders - the order service takes the locks of every fabric an order cuts
// (withFabricsLock), checks and cuts each fabric (cutRollsForOrder), saves
// the order, and undoes the cuts if the order could not be saved.
// ---------------------------------------------------------------------------

// Runs fn under the stock lock of every listed fabric.
const withFabricsLock = async (vendorId, fabricIds, fn) => {
    try {
        const targets = [...new Set(fabricIds.map(String))].map((id) => ({ Model: FabricRoll, scope: { fabricId: id } }));
        const result = await precedenceService.withScopeLocks(vendorId, targets, fn);
        if (!result.isSuccess && result.statusCode === 409 && result.message === BUSY_MESSAGE) {
            return common.returnResult(false, 409, 'The stock of these fabrics is being changed by another request. Please try again in a moment.');
        }
        return result;
    } catch (err) {
        throw err;
    }
};

/**
 * Checks that every roll can give what the order cuts from it. Call under
 * the fabric's lock.
 * @param {Object} fabric - live fabric ({ _id, name, ... })
 * @param {Map<string, number>} metersByRoll - rollId -> meters the whole order cuts from it
 * @returns returnResult - meta { changes: [{ roll, metersAfter }] }
 */
const planOrderCuts = async (vendorId, fabric, metersByRoll) => {
    try {
        const ids = [...metersByRoll.keys()];
        const rolls = await FabricRoll.find({ _id: { $in: ids }, vendorId, fabricId: fabric._id, status: 'A' }, ROLL_PROJECTION).lean();
        if (rolls.length !== ids.length) {
            return common.returnResult(false, 409, `Some rolls picked for "${fabric.name}" no longer exist. Please pick the rolls again.`);
        }
        const changes = [];
        for (const roll of rolls.sort((a, b) => a.rollNumber - b.rollNumber)) {
            const wanted = metersByRoll.get(String(roll._id));
            if (wanted - roll.remainingMeters > EPSILON) {
                return common.returnResult(false, 409, roll.remainingMeters <= 0
                    ? `Roll #${roll.rollNumber} of "${fabric.name}" is already used up. Please pick another roll.`
                    : `Roll #${roll.rollNumber} of "${fabric.name}" has only ${round2(roll.remainingMeters)} m left, but this order cuts ${round2(wanted)} m from it. Please pick the rolls again.`);
            }
            changes.push({ roll, metersAfter: Math.max(round2(roll.remainingMeters - wanted), 0) });
        }
        return common.returnResult(true, 200, 'Cuts checked', { changes });
    } catch (err) {
        throw err;
    }
};

/**
 * Cuts planned meters (planOrderCuts) for an order: one "Used for order"
 * entry per fabric. Call under the fabric's lock.
 * @returns returnResult - meta { entry, summary, undo }
 */
const cutRollsForOrder = async (vendorId, fabric, changes, userId, { orderId, orderNumber, entryDate }) => {
    try {
        return await applyRollChanges(vendorId, fabric, userId, {
            type: 'decrease',
            reason: 'usedForOrder',
            note: `Order ${orderNumber}`,
            entryDate,
            orderId,
            orderNumber
        }, changes);
    } catch (err) {
        throw err;
    }
};

/**
 * What an order still has cut from each roll, from its stock entries (cuts
 * minus returns) - the stock history is the truth, whatever the order
 * document says (e.g. an edit made while stock was not tracked).
 * @returns {Promise<Map<string, { rollId, fabricId, meters }>>} - rolls with
 *   more than 0 m only
 */
const fetchOrderNetCuts = async (vendorId, orderId) => {
    try {
        const rows = await FabricStockEntry.aggregate([
            {
                $match: {
                    vendorId: new mongoose.Types.ObjectId(String(vendorId)),
                    orderId: new mongoose.Types.ObjectId(String(orderId)),
                    status: 'A'
                }
            },
            { $project: { fabricId: 1, lines: { rollId: 1, metersBefore: 1, metersAfter: 1 } } },
            { $unwind: '$lines' },
            {
                $group: {
                    _id: '$lines.rollId',
                    fabricId: { $first: '$fabricId' },
                    meters: { $sum: { $subtract: ['$lines.metersBefore', '$lines.metersAfter'] } }
                }
            }
        ]);
        const cuts = new Map();
        rows.forEach((row) => {
            const meters = round2(row.meters);
            if (meters > EPSILON) cuts.set(String(row._id), { rollId: row._id, fabricId: row.fabricId, meters });
        });
        return cuts;
    } catch (err) {
        throw err;
    }
};

/**
 * Which of `orderIds` still have meters cut from stock (one aggregate for a
 * whole list page).
 * @returns {Promise<Set<string>>}
 */
const fetchOrdersWithCuts = async (vendorId, orderIds) => {
    try {
        if (orderIds.length === 0) return new Set();
        const rows = await FabricStockEntry.aggregate([
            {
                $match: {
                    vendorId: new mongoose.Types.ObjectId(String(vendorId)),
                    orderId: { $in: orderIds.map((id) => new mongoose.Types.ObjectId(String(id))) },
                    status: 'A'
                }
            },
            { $group: { _id: '$orderId', metersChange: { $sum: '$metersChange' } } },
            { $match: { metersChange: { $lt: -EPSILON } } },
            { $project: { _id: 1 } }
        ]);
        return new Set(rows.map((row) => String(row._id)));
    } catch (err) {
        throw err;
    }
};

/**
 * Plans putting meters back on rolls an order was cut from. A roll that no
 * longer exists is skipped (its meters are reported, not returned); a roll
 * never goes above its size. Call under the fabric's lock.
 * @param {Map<string, number>} metersByRoll - rollId -> meters to put back
 * @returns {Promise<{ changes: Array<{ roll, metersAfter }>, skippedMeters: number }>}
 */
const planOrderReturns = async (vendorId, fabric, metersByRoll) => {
    try {
        const ids = [...metersByRoll.keys()];
        const rolls = await FabricRoll.find({ _id: { $in: ids }, vendorId, fabricId: fabric._id, status: 'A' }, ROLL_PROJECTION).lean();
        const changes = [];
        let returned = 0;
        for (const roll of rolls.sort((a, b) => a.rollNumber - b.rollNumber)) {
            const metersAfter = Math.min(round2(roll.remainingMeters + metersByRoll.get(String(roll._id))), roll.rollSize);
            if (metersAfter - roll.remainingMeters > EPSILON) {
                changes.push({ roll, metersAfter });
                returned += metersAfter - roll.remainingMeters;
            }
        }
        const wanted = [...metersByRoll.values()].reduce((sum, meters) => sum + meters, 0);
        return { changes, skippedMeters: Math.max(round2(wanted - returned), 0) };
    } catch (err) {
        throw err;
    }
};

/**
 * Puts planned meters (planOrderReturns) back for an order: one "Returned
 * from order" entry per fabric. Call under the fabric's lock.
 * @returns returnResult - meta { entry, summary, undo }
 */
const returnRollsForOrder = async (vendorId, fabric, changes, userId, { orderId, orderNumber, note }) => {
    try {
        return await applyRollChanges(vendorId, fabric, userId, {
            type: 'increase',
            reason: 'returnedFromOrder',
            note,
            entryDate: new Date(),
            orderId,
            orderNumber
        }, changes);
    } catch (err) {
        throw err;
    }
};

/**
 * The rolls of one fabric as an order being EDITED may cut them: every roll
 * in stock plus the rolls this order already cuts, each with what is free
 * for this order (its remaining meters + what this order already takes from
 * it - that comes back if the order takes less).
 * @param {Map<string, { meters }>} orderCuts - fetchOrderNetCuts of the order
 * @returns returnResult - meta { fabric, rolls }
 */
const fetchRollsForOrderEdit = async (vendorId, fabricId, orderCuts, companyMasterData) => {
    try {
        const fabric = await findLiveFabric(vendorId, fabricId);
        if (!fabric) return common.returnResult(false, 404, 'Fabric not found.');
        const ownIds = [...orderCuts.values()]
            .filter((cut) => String(cut.fabricId) === String(fabricId))
            .map((cut) => cut.rollId);
        const rolls = await FabricRoll.find(
            { vendorId, fabricId, status: 'A', $or: [{ remainingMeters: { $gt: 0 } }, { _id: { $in: ownIds } }] },
            ROLL_PROJECTION
        ).sort({ rollSize: 1, rollNumber: 1 }).lean();
        const threshold = resolveLowStockThreshold(companyMasterData);
        return common.returnResult(true, 200, 'Rolls fetched successfully', {
            fabric: { ...fabric, isLowStock: isLowStock(fabric.totalMeters, threshold) },
            rolls: rolls.map((roll) => ({
                ...roll,
                remainingMeters: round2(roll.remainingMeters + (orderCuts.get(String(roll._id))?.meters || 0))
            }))
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Decrease: `meters` cut from each listed roll (a whole roll = its remaining
 * meters). Never below 0. Works on any roll, also one of a size the vendor
 * no longer offers.
 * @param {Object} body - { lines: [{ rollId (decoded), meters }], reason, note, entryDate }
 */
const decreaseStock = async (vendorId, fabricId, { lines, reason, note, entryDate }, userId) => {
    try {
        const result = await changeRolls(vendorId, fabricId, userId, { type: 'decrease', reason, note, entryDate }, lines, (roll, line) => {
            try {
                if (roll.remainingMeters <= 0) return { error: `Roll #${roll.rollNumber} is already used up.` };
                if (line.meters - roll.remainingMeters > EPSILON) {
                    return { error: `Roll #${roll.rollNumber} has only ${round2(roll.remainingMeters)} m left - you can't take ${line.meters} m.` };
                }
                return { meters: Math.max(round2(roll.remainingMeters - line.meters), 0) };
            } catch (err) {
                throw err;
            }
        });
        if (result.isSuccess) result.message = 'Stock decreased';
        return result;
    } catch (err) {
        throw err;
    }
};

/**
 * Adjustment: each listed roll's remaining meters set to a counted value
 * (0 .. its roll size). Rolls whose value is unchanged are left out of the
 * entry; nothing changed at all = refused.
 * @param {Object} body - { lines: [{ rollId (decoded), remainingMeters }], note, entryDate }
 */
const adjustStock = async (vendorId, fabricId, { lines, note, entryDate }, userId) => {
    try {
        const result = await changeRolls(vendorId, fabricId, userId, { type: 'adjustment', reason: null, note, entryDate }, lines, (roll, line) => {
            try {
                if (line.remainingMeters - roll.rollSize > EPSILON) {
                    return { error: `Roll #${roll.rollNumber} is a ${roll.rollSize} m roll - it can't have ${line.remainingMeters} m left.` };
                }
                return { meters: line.remainingMeters };
            } catch (err) {
                throw err;
            }
        });
        if (result.isSuccess) result.message = 'Stock adjusted';
        return result;
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------

// { [userId]: name } for the given ids (this vendor's users only).
const fetchUserNames = async (vendorId, userIds) => {
    try {
        const ids = [...new Set(userIds.filter(Boolean).map(String))];
        if (ids.length === 0) return {};
        const users = await User.find({ _id: { $in: ids }, vendorId }, { name: 1 }).lean();
        return Object.fromEntries(users.map((user) => [String(user._id), user.name]));
    } catch (err) {
        throw err;
    }
};

/**
 * Stock entries, newest first (by entry date, then recorded time).
 * @param {Object} query - validated stockHistoryQuerySchema (ids decoded)
 * @returns returnResult - meta { entries (with userName), pagination }
 */
const fetchHistory = async (vendorId, { page, limit, fabricId, type, userId, fromDate, toDate }) => {
    try {
        const filter = { vendorId, status: 'A' };
        if (fabricId) filter.fabricId = fabricId;
        if (type) filter.type = type;
        if (userId) filter.createdBy = userId;
        if (fromDate || toDate) {
            filter.entryDate = {};
            if (fromDate) filter.entryDate.$gte = fromDate;
            if (toDate) filter.entryDate.$lte = toDate;
        }

        const [entries, total] = await Promise.all([
            FabricStockEntry.find(filter, ENTRY_PROJECTION).sort({ entryDate: -1, createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
            FabricStockEntry.countDocuments(filter)
        ]);
        const names = await fetchUserNames(vendorId, entries.map((entry) => entry.createdBy));
        return common.returnResult(true, 200, 'Stock history fetched successfully', {
            entries: entries.map((entry) => ({ ...entry, userName: names[String(entry.createdBy)] || null })),
            pagination: { total, page, limit, totalPages: Math.max(Math.ceil(total / limit), 1) }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * The users who made stock entries (for the history's "By" filter) - read
 * from the entries, so a staff user without access to Users still sees them.
 * @returns returnResult - meta { users: [{ _id, name }] }
 */
const fetchHistoryUsers = async (vendorId) => {
    try {
        const ids = await FabricStockEntry.distinct('createdBy', { vendorId, status: 'A' });
        const names = await fetchUserNames(vendorId, ids);
        const users = Object.entries(names)
            .map(([_id, name]) => ({ _id, name }))
            .sort((a, b) => String(a.name).localeCompare(String(b.name)));
        return common.returnResult(true, 200, 'Users fetched successfully', { users });
    } catch (err) {
        throw err;
    }
};

export default {
    STOCK_REASON_LABELS,
    resolveLowStockThreshold,
    isLowStock,
    createOpeningStock,
    discardOpeningStock,
    fetchStockList,
    fetchFabricRolls,
    increaseStock,
    decreaseStock,
    adjustStock,
    findLiveFabric,
    withFabricsLock,
    planOrderCuts,
    cutRollsForOrder,
    fetchOrderNetCuts,
    fetchOrdersWithCuts,
    planOrderReturns,
    returnRollsForOrder,
    fetchRollsForOrderEdit,
    fetchUserNames,
    fetchHistory,
    fetchHistoryUsers
};
