import MeasurementMaster, { DEFAULT_MEASUREMENTS_ALLOWED } from '../models/MeasurementMaster.js';
import common from '../utils/common.js';

// Statuses that count as an existing measurement (toward the limit, and for
// name uniqueness). Deleted ('D') records count for nothing.
const LIVE_STATUSES = ['A', 'I'];

// Only these fields ever leave the service.
const LIST_PROJECTION = { name: 1, status: 1, createdAt: 1, updatedAt: 1 };

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

const toNameKey = (name) => name.toLowerCase();
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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

const countLiveMeasurements = async (vendorId) => {
    try {
        return await MeasurementMaster.countDocuments({ vendorId, status: { $in: LIVE_STATUSES } });
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await countLiveMeasurements(vendorId);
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
                sort: SORTS[sortBy] || SORTS.newest,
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

const fetchMeasurementById = async (vendorId, id) => {
    try {
        const result = await common.getDocument(MeasurementMaster, vendorId, id, { select: LIST_PROJECTION });
        if (!result.isSuccess) return result;
        return common.returnResult(true, 200, 'Measurement fetched successfully', { measurement: result.meta.document });
    } catch (err) {
        throw err;
    }
};

const createMeasurement = async (vendorId, companyMasterData, name, userId) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const limitMessage = `You can create at most ${limit} measurement(s). Delete one or contact support to raise the limit.`;

        if (limit !== null && (await countLiveMeasurements(vendorId)) >= limit) {
            return common.returnResult(false, 403, limitMessage);
        }

        const nameKey = toNameKey(name);
        const now = new Date();

        // Upsert on the unique (vendorId, nameKey) key: a live measurement with
        // the same name is matched instead of inserted, and MongoDB retries
        // concurrent upserts on that key itself - no duplicate-key error path.
        // vendorId/nameKey come from the filter on insert. Timestamps are set
        // here (timestamps: false) so a matched existing record is not touched.
        const result = await MeasurementMaster.findOneAndUpdate(
            { vendorId, nameKey },
            {
                $setOnInsert: {
                    name,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now,
                    createdAt: now,
                    updatedAt: now
                }
            },
            {
                upsert: true,
                returnDocument: 'after',
                includeResultMetadata: true,
                runValidators: true,
                timestamps: false,
                lean: true,
                projection: LIST_PROJECTION
            }
        );

        if (result.lastErrorObject?.updatedExisting) {
            return common.returnResult(false, 409, `A measurement named "${result.value.name}" already exists.`);
        }

        // Creates racing past the count above can all insert - count only the
        // live records created up to this one (ObjectIds grow with time), so
        // the earliest ones within the limit stay and only the excess is undone.
        const rank = limit === null ? 0 : await MeasurementMaster.countDocuments({
            vendorId,
            status: { $in: LIVE_STATUSES },
            _id: { $lte: result.value._id }
        });
        if (limit !== null && rank > limit) {
            await MeasurementMaster.deleteOne({ _id: result.value._id, vendorId });
            return common.returnResult(false, 403, limitMessage);
        }

        return common.returnResult(true, 201, 'Measurement created successfully', { measurement: result.value });
    } catch (err) {
        throw err;
    }
};

const updateMeasurement = async (vendorId, id, name, userId) => {
    try {
        const nameKey = toNameKey(name);
        const duplicate = await MeasurementMaster.exists({ vendorId, nameKey, _id: { $ne: id } });
        if (duplicate) {
            return common.returnResult(false, 409, `A measurement named "${name}" already exists.`);
        }

        const result = await common.updateDocument(MeasurementMaster, vendorId, id, { name, nameKey }, userId);
        if (!result.isSuccess) return result;

        const { _id, name: savedName, status, createdAt, updatedAt } = result.meta.document;
        return common.returnResult(true, 200, 'Measurement updated successfully', {
            measurement: { _id, name: savedName, status, createdAt, updatedAt }
        });
    } catch (err) {
        throw err;
    }
};

// status: 'A' (activate) or 'I' (deactivate). Neither changes the live count.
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

// Soft delete. nameKey is removed so the unique index frees the name for a
// new measurement.
const deleteMeasurement = async (vendorId, id, userId) => {
    try {
        const idCheck = common.validateObjectId(id);
        if (!idCheck.valid) return common.returnResult(false, 400, idCheck.message);

        const deleted = await MeasurementMaster.findOneAndUpdate(
            { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
            { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() }, $unset: { nameKey: 1 } },
            { projection: { _id: 1 }, lean: true }
        );
        if (!deleted) return common.returnResult(false, 404, 'Measurement not found.');

        return common.returnResult(true, 200, 'Measurement deleted successfully');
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
    changeMeasurementStatus,
    deleteMeasurement
};
