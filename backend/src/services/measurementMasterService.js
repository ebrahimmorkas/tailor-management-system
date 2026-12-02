import MeasurementMaster, { DEFAULT_MEASUREMENTS_ALLOWED } from '../models/MeasurementMaster.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const LIST_PROJECTION = { name: 1, precedence: 1, status: 1, createdAt: 1, updatedAt: 1 };

const SORTS = {
    precedence: { precedence: 1, _id: 1 },
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

const toNameKey = (name) => name.toLowerCase();
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The ordered list: all of this vendor's measurements.
const scopeOf = (vendorId) => ({ vendorId });
const lockOf = (vendorId) => ({ Model: MeasurementMaster, scope: scopeOf(vendorId) });
const duplicateMessage = (name) => `A measurement named "${name}" already exists.`;

// CompanyMaster.numberOfMeasurementsAllowed: null = unlimited; a document
// written before the field existed (undefined) gets the model default.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfMeasurementsAllowed;
        return limit === undefined ? DEFAULT_MEASUREMENTS_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await precedenceService.countLive(MeasurementMaster, scopeOf(vendorId));
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Measurement usage fetched successfully', { usage: { used, limit, remaining } });
    } catch (err) {
        throw err;
    }
};

const fetchMeasurements = async (vendorId, companyMasterData, { page, limit, search, status, sortBy, fromDate, toDate }) => {
    try {
        const filter = {};
        if (search) filter.nameKey = { $regex: escapeRegex(toNameKey(search)) };
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        // getDocuments always adds vendorId and the status rule on top of filter.
        const [listResult, usageResult] = await Promise.all([
            common.getDocuments(MeasurementMaster, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: SORTS[sortBy] || SORTS.precedence,
                select: LIST_PROJECTION,
                page,
                limit
            }),
            fetchUsage(vendorId, companyMasterData)
        ]);

        if (!listResult.isSuccess) return listResult;

        const { documents, total } = listResult.meta;
        return common.returnResult(true, 200, 'Measurements fetched successfully', {
            measurements: documents,
            pagination: {
                total,
                page: listResult.meta.page,
                limit: listResult.meta.limit,
                totalPages: Math.max(Math.ceil(total / listResult.meta.limit), 1)
            },
            usage: usageResult.meta.usage
        });
    } catch (err) {
        throw err;
    }
};

// One live measurement of this vendor, or null.
const findLiveMeasurement = async (vendorId, id, projection = LIST_PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await MeasurementMaster.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

const fetchMeasurementById = async (vendorId, id) => {
    try {
        const measurement = await findLiveMeasurement(vendorId, id);
        if (!measurement) return common.returnResult(false, 404, 'Measurement not found.');
        return common.returnResult(true, 200, 'Measurement fetched successfully', { measurement });
    } catch (err) {
        throw err;
    }
};

/**
 * New measurement at `precedence` (missing / past the end = last). The
 * limit, the name check and the numbering run under the list lock, so
 * simultaneous creates can neither pass the limit nor share a position.
 */
const createMeasurement = async (vendorId, companyMasterData, { name, precedence }, userId) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const scope = scopeOf(vendorId);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const nameKey = toNameKey(name);
                if (await MeasurementMaster.exists({ vendorId, nameKey })) {
                    return common.returnResult(false, 409, duplicateMessage(name));
                }

                const used = await precedenceService.countLive(MeasurementMaster, scope);
                if (limit !== null && used >= limit) {
                    return common.returnResult(false, 403, `You can create at most ${limit} measurement(s). Delete one or contact support to raise the limit.`);
                }

                const position = precedenceService.insertPosition(precedence, used);
                await precedenceService.openGap(MeasurementMaster, scope, position);

                const now = new Date();
                const outcome = await settle(MeasurementMaster.create({
                    vendorId,
                    name,
                    nameKey,
                    precedence: position,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (outcome.error) {
                    // Undo the room made for it.
                    await precedenceService.closeGap(MeasurementMaster, scope, position);
                    if (outcome.error.code === 11000) return common.returnResult(false, 409, duplicateMessage(name));
                    throw outcome.error;
                }

                const { _id, status, createdAt, updatedAt } = outcome.value;
                return common.returnResult(true, 201, 'Measurement created successfully', {
                    measurement: { _id, name, precedence: position, status, createdAt, updatedAt }
                });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Renames a measurement and, when `precedence` is given, moves it there
 * (past the end = last; the rows in between shift).
 */
const updateMeasurement = async (vendorId, id, { name, precedence }, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid measurement id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveMeasurement(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Measurement not found.');

                const nameKey = toNameKey(name);
                if (await MeasurementMaster.exists({ vendorId, nameKey, _id: { $ne: id } })) {
                    return common.returnResult(false, 409, duplicateMessage(name));
                }

                const outcome = await settle(MeasurementMaster.updateOne(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { name, nameKey, updatedBy: userId || null } },
                    { runValidators: true }
                ));
                if (outcome.error) {
                    if (outcome.error.code === 11000) return common.returnResult(false, 409, duplicateMessage(name));
                    throw outcome.error;
                }

                if (precedence !== undefined) {
                    await precedenceService.moveTo(MeasurementMaster, scopeOf(vendorId), current, precedence, userId);
                }

                const measurement = await findLiveMeasurement(vendorId, id);
                return common.returnResult(true, 200, 'Measurement updated successfully', { measurement });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// One step up / down in the vendor's order.
const moveMeasurement = async (vendorId, id, direction, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid measurement id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveMeasurement(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Measurement not found.');

                const result = await precedenceService.moveByStep(MeasurementMaster, scopeOf(vendorId), current, direction, userId);
                if (!result.moved) {
                    return common.returnResult(false, 400, direction === 'up' ? 'This measurement is already first.' : 'This measurement is already last.');
                }
                return common.returnResult(true, 200, `Measurement moved ${direction}`, { precedence: result.precedence });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// status: 'A' (activate) or 'I' (deactivate). Neither changes the live count
// or the order.
const changeMeasurementStatus = async (vendorId, id, status, userId) => {
    try {
        const result = status === 'A'
            ? await common.activateDocument(MeasurementMaster, vendorId, id, userId)
            : await common.deactivateDocument(MeasurementMaster, vendorId, id, userId);
        if (!result.isSuccess) return result;

        const label = status === 'A' ? 'active' : 'inactive';
        const message = result.meta.changed ? `Measurement marked ${label}` : `Measurement is already ${label}`;
        return common.returnResult(true, 200, message, { status, changed: result.meta.changed });
    } catch (err) {
        throw err;
    }
};

// Soft delete. nameKey is removed so the unique index frees the name, and
// the measurements below it move up one.
const deleteMeasurement = async (vendorId, id, userId) => {
    try {
        const idCheck = common.validateObjectId(id);
        if (!idCheck.valid) return common.returnResult(false, 400, idCheck.message);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const deleted = await MeasurementMaster.findOneAndUpdate(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() }, $unset: { nameKey: 1 } },
                    { projection: { _id: 1, precedence: 1 }, lean: true }
                );
                if (!deleted) return common.returnResult(false, 404, 'Measurement not found.');

                await precedenceService.closeGap(MeasurementMaster, scopeOf(vendorId), deleted.precedence);
                return common.returnResult(true, 200, 'Measurement deleted successfully');
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

export default {
    fetchUsage,
    fetchMeasurements,
    fetchMeasurementById,
    createMeasurement,
    updateMeasurement,
    moveMeasurement,
    changeMeasurementStatus,
    deleteMeasurement
};
