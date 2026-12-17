import mongoose from 'mongoose';
import ClothType, { DEFAULT_TYPES_OF_CLOTHES_ALLOWED, SKIPPED_WORKS_MAX } from '../models/ClothType.js';
import ClothSubType from '../models/ClothSubType.js';
import WorkMaster from '../models/WorkMaster.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const PROJECTION = { name: 1, price: 1, skippedWorkIds: 1, precedence: 1, status: 1, createdAt: 1, updatedAt: 1 };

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

// The two ordered lists a type touches: all of the vendor's types, and the
// sub types of this one type.
const typeScope = (vendorId) => ({ vendorId });
const subTypeScope = (vendorId, typeId) => ({ vendorId, clothTypeId: String(typeId) });
const typeLock = (vendorId) => ({ Model: ClothType, scope: typeScope(vendorId) });
const subTypeLock = (vendorId, typeId) => ({ Model: ClothSubType, scope: subTypeScope(vendorId, typeId) });

const duplicateMessage = (name) => `A type named "${name}" already exists.`;
const UNKNOWN_SKIPPED_WORK = 'A work picked as "not needed" no longer exists (it may have been deleted). Reload the page and pick again.';
const isDuplicateName = (error) => error?.code === 11000;

// CompanyMaster.numberOfTypesOfClothesAllowed: null = unlimited; a document
// written before the field existed (undefined) gets the model default.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfTypesOfClothesAllowed;
        return limit === undefined ? DEFAULT_TYPES_OF_CLOTHES_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await precedenceService.countLive(ClothType, typeScope(vendorId));
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Type usage fetched successfully', { usage: { used, limit, remaining } });
    } catch (err) {
        throw err;
    }
};

// { typeId: number of live sub types } for the types on one page - one
// aggregate over the (vendorId, clothTypeId, status, ...) index.
const countSubTypesByType = async (vendorId, typeIds) => {
    try {
        if (typeIds.length === 0) return {};
        const rows = await ClothSubType.aggregate([
            {
                $match: {
                    vendorId: new mongoose.Types.ObjectId(String(vendorId)),
                    clothTypeId: { $in: typeIds },
                    status: { $in: LIVE_STATUSES }
                }
            },
            { $group: { _id: '$clothTypeId', count: { $sum: 1 } } }
        ]);
        return Object.fromEntries(rows.map((row) => [String(row._id), row.count]));
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} query - validated listClothTypesQuerySchema
 * @param {boolean} includeSubTypeCounts - only when sub types are visible to this vendor
 */
const fetchClothTypes = async (vendorId, companyMasterData, { page, limit, search, status, sortBy, fromDate, toDate }, includeSubTypeCounts) => {
    try {
        const filter = {};
        if (search) filter.nameKey = { $regex: escapeRegex(toNameKey(search)) };
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        const [listResult, usageResult] = await Promise.all([
            common.getDocuments(ClothType, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: SORTS[sortBy] || SORTS.precedence,
                select: PROJECTION,
                page,
                limit
            }),
            fetchUsage(vendorId, companyMasterData)
        ]);
        if (!listResult.isSuccess) return listResult;

        const { documents, total } = listResult.meta;
        const counts = includeSubTypeCounts ? await countSubTypesByType(vendorId, documents.map((doc) => doc._id)) : null;
        const types = counts
            ? documents.map((doc) => ({ ...doc, subTypeCount: counts[String(doc._id)] || 0 }))
            : documents;

        return common.returnResult(true, 200, 'Types fetched successfully', {
            types,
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

const fetchClothTypeById = async (vendorId, id) => {
    try {
        const result = await common.getDocument(ClothType, vendorId, id, { select: PROJECTION });
        if (!result.isSuccess) return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Type not found.' : result.message);
        return common.returnResult(true, 200, 'Type fetched successfully', { type: result.meta.document });
    } catch (err) {
        throw err;
    }
};

// One live type of this vendor (for the sub type service too), or null.
const findLiveType = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await ClothType.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Skipped works
// ---------------------------------------------------------------------------

/**
 * The vendor's live works (active and inactive), in Work Master order, for
 * the "works not needed" choice on the type form: [{ _id, name, status }].
 * [] when no work is created yet - the type is saved without any.
 */
const fetchWorkOptions = async (vendorId) => {
    try {
        const works = await WorkMaster.find({ vendorId, status: { $in: LIVE_STATUSES } }, { name: 1, status: 1 })
            .sort({ precedence: 1, _id: 1 })
            .limit(SKIPPED_WORKS_MAX)
            .lean();
        return common.returnResult(true, 200, 'Works fetched successfully', { works });
    } catch (err) {
        throw err;
    }
};

/**
 * Checks the works picked to skip (decoded ids) are live works of the vendor.
 * @returns {Promise<Object|null>} a failed result, or null when all are fine
 */
const checkSkippedWorks = async (vendorId, skippedWorkIds) => {
    try {
        if (!skippedWorkIds?.length) return null;
        const found = await WorkMaster.countDocuments({ _id: { $in: skippedWorkIds }, vendorId, status: { $in: LIVE_STATUSES } });
        return found === skippedWorkIds.length ? null : common.returnResult(false, 404, UNKNOWN_SKIPPED_WORK);
    } catch (err) {
        throw err;
    }
};

/**
 * The works each cloth skips: Map(clothTypeId string -> Set of workId
 * strings), only for cloths that skip any. Deleted cloths are included - an
 * order keeps pointing at its cloth.
 */
const fetchSkippedWorksByType = async (vendorId, clothTypeIds) => {
    try {
        const ids = [...new Set((clothTypeIds || []).map(String))];
        if (ids.length === 0) return new Map();
        const types = await ClothType.find(
            { _id: { $in: ids }, vendorId, 'skippedWorkIds.0': { $exists: true } },
            { skippedWorkIds: 1 }
        ).lean();
        return new Map(types.map((type) => [String(type._id), new Set(type.skippedWorkIds.map(String))]));
    } catch (err) {
        throw err;
    }
};

/**
 * New type at `precedence` (missing / past the end = last). The limit, the
 * name check and the numbering all run under the list lock, so simultaneous
 * creates can neither pass the limit nor share a position.
 */
const createClothType = async (vendorId, companyMasterData, { name, price = null, precedence, skippedWorkIds = [] }, userId) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const scope = typeScope(vendorId);
        const skippedRefusal = await checkSkippedWorks(vendorId, skippedWorkIds);
        if (skippedRefusal) return skippedRefusal;

        return await precedenceService.withScopeLocks(vendorId, [typeLock(vendorId)], async () => {
            try {
                const nameKey = toNameKey(name);
                if (await ClothType.exists({ vendorId, nameKey })) {
                    return common.returnResult(false, 409, duplicateMessage(name));
                }

                const used = await precedenceService.countLive(ClothType, scope);
                if (limit !== null && used >= limit) {
                    return common.returnResult(false, 403, `You can create at most ${limit} type(s) of clothes. Delete one or contact support to raise the limit.`);
                }

                const position = precedenceService.insertPosition(precedence, used);
                await precedenceService.openGap(ClothType, scope, position);

                const now = new Date();
                const outcome = await settle(ClothType.create({
                    vendorId,
                    name,
                    nameKey,
                    price,
                    skippedWorkIds,
                    precedence: position,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (outcome.error) {
                    // Undo the room made for it.
                    await precedenceService.closeGap(ClothType, scope, position);
                    if (isDuplicateName(outcome.error)) return common.returnResult(false, 409, duplicateMessage(name));
                    throw outcome.error;
                }

                const { _id, status, createdAt, updatedAt } = outcome.value;
                return common.returnResult(true, 201, 'Type created successfully', {
                    type: { _id, name, price, skippedWorkIds, precedence: position, status, createdAt, updatedAt }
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
 * Saves a type's name and price (null = no price), its skipped works when
 * given (undefined = left as they are) and, when `precedence` is given, moves
 * it there (past the end = last; the rows in between shift).
 */
const updateClothType = async (vendorId, id, { name, price = null, precedence, skippedWorkIds }, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid type id.');
        const scope = typeScope(vendorId);
        const skippedRefusal = await checkSkippedWorks(vendorId, skippedWorkIds);
        if (skippedRefusal) return skippedRefusal;
        const changes = { name, nameKey: toNameKey(name), price, updatedBy: userId || null };
        if (skippedWorkIds !== undefined) changes.skippedWorkIds = skippedWorkIds;

        return await precedenceService.withScopeLocks(vendorId, [typeLock(vendorId)], async () => {
            try {
                const current = await findLiveType(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Type not found.');

                const nameKey = toNameKey(name);
                if (await ClothType.exists({ vendorId, nameKey, _id: { $ne: id } })) {
                    return common.returnResult(false, 409, duplicateMessage(name));
                }

                const outcome = await settle(ClothType.updateOne(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: changes },
                    { runValidators: true }
                ));
                if (outcome.error) {
                    if (isDuplicateName(outcome.error)) return common.returnResult(false, 409, duplicateMessage(name));
                    throw outcome.error;
                }

                if (precedence !== undefined) {
                    await precedenceService.moveTo(ClothType, scope, current, precedence, userId);
                }

                const type = await findLiveType(vendorId, id);
                return common.returnResult(true, 200, 'Type updated successfully', { type });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// One step up / down in the vendor's order.
const moveClothType = async (vendorId, id, direction, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid type id.');

        return await precedenceService.withScopeLocks(vendorId, [typeLock(vendorId)], async () => {
            try {
                const current = await findLiveType(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Type not found.');

                const result = await precedenceService.moveByStep(ClothType, typeScope(vendorId), current, direction, userId);
                if (!result.moved) {
                    return common.returnResult(false, 400, direction === 'up' ? 'This type is already first.' : 'This type is already last.');
                }
                return common.returnResult(true, 200, `Type moved ${direction}`, { precedence: result.precedence });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

const activateClothType = async (vendorId, id, userId) => {
    try {
        const result = await common.activateDocument(ClothType, vendorId, id, userId);
        if (!result.isSuccess) return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Type not found.' : result.message);

        const message = result.meta.changed ? 'Type marked active' : 'Type is already active';
        return common.returnResult(true, 200, message, { status: 'A', changed: result.meta.changed });
    } catch (err) {
        throw err;
    }
};

// Deactivating a type deactivates its active sub types too (an active sub
// type never sits under an inactive type). Holds the sub type list lock so a
// sub type cannot be activated / created under it at the same moment.
const deactivateClothType = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid type id.');

        return await precedenceService.withScopeLocks(vendorId, [subTypeLock(vendorId, id)], async () => {
            try {
                const result = await common.deactivateDocument(ClothType, vendorId, id, userId);
                if (!result.isSuccess) return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Type not found.' : result.message);

                const now = new Date();
                const cascade = await ClothSubType.updateMany(
                    { ...subTypeScope(vendorId, id), status: 'A' },
                    { $set: { status: 'I', inActiveMarkedBy: userId || null, inActiveMarkedDate: now, updatedBy: userId || null } }
                );
                const subTypesDeactivated = cascade.modifiedCount;

                const base = result.meta.changed ? 'Type marked inactive' : 'Type is already inactive';
                const message = subTypesDeactivated ? `${base}, along with ${subTypesDeactivated} sub type(s)` : base;
                return common.returnResult(true, 200, message, { status: 'I', changed: result.meta.changed, subTypesDeactivated });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Soft delete: the type and all its sub types. The types below it move up
// one; the name (and its sub type names) are freed.
const deleteClothType = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid type id.');

        return await precedenceService.withScopeLocks(vendorId, [typeLock(vendorId), subTypeLock(vendorId, id)], async () => {
            try {
                const now = new Date();
                const deleted = await ClothType.findOneAndUpdate(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { status: 'D', deletedBy: userId || null, deletedAt: now }, $unset: { nameKey: 1 } },
                    { projection: { _id: 1, precedence: 1 }, lean: true }
                );
                if (!deleted) return common.returnResult(false, 404, 'Type not found.');

                await precedenceService.closeGap(ClothType, typeScope(vendorId), deleted.precedence);
                const cascade = await ClothSubType.updateMany(
                    { ...subTypeScope(vendorId, id), status: { $in: LIVE_STATUSES } },
                    { $set: { status: 'D', deletedBy: userId || null, deletedAt: now }, $unset: { nameKey: 1 } }
                );
                const subTypesDeleted = cascade.modifiedCount;

                const message = subTypesDeleted
                    ? `Type deleted, along with ${subTypesDeleted} sub type(s)`
                    : 'Type deleted successfully';
                return common.returnResult(true, 200, message, { subTypesDeleted });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

export default {
    fetchWorkOptions,
    checkSkippedWorks,
    fetchSkippedWorksByType,
    fetchUsage,
    fetchClothTypes,
    fetchClothTypeById,
    findLiveType,
    createClothType,
    updateClothType,
    moveClothType,
    activateClothType,
    deactivateClothType,
    deleteClothType
};
