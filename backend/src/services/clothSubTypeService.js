import ClothSubType, { DEFAULT_SUB_TYPES_OF_CLOTHES_ALLOWED } from '../models/ClothSubType.js';
import clothTypeService from './clothTypeService.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const PROJECTION = { clothTypeId: 1, name: 1, price: 1, precedence: 1, status: 1, createdAt: 1, updatedAt: 1 };
const TYPE_PROJECTION = { _id: 1, name: 1, status: 1 };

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

// The ordered list a sub type lives in: the sub types of one type.
const scopeOf = (vendorId, typeId) => ({ vendorId, clothTypeId: String(typeId) });
const lockOf = (vendorId, typeId) => ({ Model: ClothSubType, scope: scopeOf(vendorId, typeId) });

const duplicateMessage = (name, typeName) => `"${typeName}" already has a sub type named "${name}".`;
const typeNotFound = () => common.returnResult(false, 404, 'Type not found.');
const subTypeNotFound = () => common.returnResult(false, 404, 'Sub type not found.');
const limitMessage = (limit, typeName) => `"${typeName}" can have at most ${limit} sub type(s). Delete one or contact support to raise the limit.`;

// CompanyMaster.numberOfSubTypesOfClothesAllowed - PER TYPE. null = unlimited;
// missing field = the model default.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfSubTypesOfClothesAllowed;
        return limit === undefined ? DEFAULT_SUB_TYPES_OF_CLOTHES_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

const buildUsage = (used, limit) => {
    try {
        return { used, limit, remaining: limit === null ? null : Math.max(limit - used, 0) };
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } within one type.
const fetchUsage = async (vendorId, companyMasterData, typeId) => {
    try {
        const type = await clothTypeService.findLiveType(vendorId, typeId, TYPE_PROJECTION);
        if (!type) return typeNotFound();
        const used = await precedenceService.countLive(ClothSubType, scopeOf(vendorId, typeId));
        return common.returnResult(true, 200, 'Sub type usage fetched successfully', { usage: buildUsage(used, resolveLimit(companyMasterData)) });
    } catch (err) {
        throw err;
    }
};

const fetchClothSubTypes = async (vendorId, companyMasterData, { typeId, page, limit, search, status, sortBy, fromDate, toDate }) => {
    try {
        const type = await clothTypeService.findLiveType(vendorId, typeId, TYPE_PROJECTION);
        if (!type) return typeNotFound();

        const filter = { clothTypeId: typeId };
        if (search) filter.nameKey = { $regex: escapeRegex(toNameKey(search)) };
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        const [listResult, used] = await Promise.all([
            common.getDocuments(ClothSubType, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: SORTS[sortBy] || SORTS.precedence,
                select: PROJECTION,
                page,
                limit
            }),
            precedenceService.countLive(ClothSubType, scopeOf(vendorId, typeId))
        ]);
        if (!listResult.isSuccess) return listResult;

        const { documents, total } = listResult.meta;
        return common.returnResult(true, 200, 'Sub types fetched successfully', {
            type,
            subTypes: documents,
            pagination: {
                total,
                page: listResult.meta.page,
                limit: listResult.meta.limit,
                totalPages: Math.max(Math.ceil(total / listResult.meta.limit), 1)
            },
            usage: buildUsage(used, resolveLimit(companyMasterData))
        });
    } catch (err) {
        throw err;
    }
};

// One live sub type of this vendor, or null.
const findLiveSubType = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await ClothSubType.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

const fetchClothSubTypeById = async (vendorId, id) => {
    try {
        const subType = await findLiveSubType(vendorId, id);
        if (!subType) return subTypeNotFound();
        return common.returnResult(true, 200, 'Sub type fetched successfully', { subType });
    } catch (err) {
        throw err;
    }
};

/**
 * New sub type under an ACTIVE type, at `precedence` within that type
 * (missing / past the end = last). Limit, name check and numbering run under
 * the type's sub type list lock.
 */
const createClothSubType = async (vendorId, companyMasterData, { typeId, name, price, precedence }, userId) => {
    try {
        if (!common.validateObjectId(typeId).valid) return typeNotFound();
        const limit = resolveLimit(companyMasterData);
        const scope = scopeOf(vendorId, typeId);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId, typeId)], async () => {
            try {
                const type = await clothTypeService.findLiveType(vendorId, typeId, TYPE_PROJECTION);
                if (!type) return typeNotFound();
                if (type.status !== 'A') {
                    return common.returnResult(false, 409, `"${type.name}" is inactive. Activate it before adding sub types.`);
                }

                const nameKey = toNameKey(name);
                if (await ClothSubType.exists({ ...scope, nameKey })) {
                    return common.returnResult(false, 409, duplicateMessage(name, type.name));
                }

                const used = await precedenceService.countLive(ClothSubType, scope);
                if (limit !== null && used >= limit) return common.returnResult(false, 403, limitMessage(limit, type.name));

                const position = precedenceService.insertPosition(precedence, used);
                await precedenceService.openGap(ClothSubType, scope, position);

                const now = new Date();
                const outcome = await settle(ClothSubType.create({
                    vendorId,
                    clothTypeId: typeId,
                    name,
                    nameKey,
                    price,
                    precedence: position,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (outcome.error) {
                    await precedenceService.closeGap(ClothSubType, scope, position);
                    if (outcome.error.code === 11000) return common.returnResult(false, 409, duplicateMessage(name, type.name));
                    throw outcome.error;
                }

                const { _id, status, createdAt, updatedAt } = outcome.value;
                return common.returnResult(true, 201, 'Sub type created successfully', {
                    subType: { _id, clothTypeId: type._id, name, price, precedence: position, status, createdAt, updatedAt }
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
 * Saves a sub type's name and price (price left out = unchanged);
 * `precedence` moves it within its type. A different
 * `typeId` moves it to that type instead: placed last there (precedence is
 * ignored), the old type's list closes the gap. An active sub type cannot be
 * moved into an inactive type, and the new type's limit applies.
 */
const updateClothSubType = async (vendorId, companyMasterData, id, { typeId, name, price, precedence }, userId) => {
    try {
        const current = await findLiveSubType(vendorId, id, { _id: 1, clothTypeId: 1 });
        if (!current) return subTypeNotFound();

        const fromTypeId = String(current.clothTypeId);
        const toTypeId = typeId ? String(typeId) : fromTypeId;
        if (!common.validateObjectId(toTypeId).valid) return typeNotFound();
        const isMovingType = toTypeId !== fromTypeId;

        const locks = [lockOf(vendorId, fromTypeId)];
        if (isMovingType) locks.push(lockOf(vendorId, toTypeId));

        return await precedenceService.withScopeLocks(vendorId, locks, async () => {
            try {
                // Re-read under the lock: it may have moved / been deleted meanwhile.
                const subType = await findLiveSubType(vendorId, id, { _id: 1, clothTypeId: 1, precedence: 1, status: 1 });
                if (!subType || String(subType.clothTypeId) !== fromTypeId) return subTypeNotFound();

                const targetType = await clothTypeService.findLiveType(vendorId, toTypeId, TYPE_PROJECTION);
                if (!targetType) return typeNotFound();

                const targetScope = scopeOf(vendorId, toTypeId);
                const nameKey = toNameKey(name);
                if (await ClothSubType.exists({ ...targetScope, nameKey, _id: { $ne: id } })) {
                    return common.returnResult(false, 409, duplicateMessage(name, targetType.name));
                }

                const changes = { name, nameKey, updatedBy: userId || null };
                if (price !== undefined) changes.price = price;
                if (isMovingType) {
                    if (subType.status === 'A' && targetType.status !== 'A') {
                        return common.returnResult(false, 409, `"${targetType.name}" is inactive. Activate it, or deactivate this sub type, before moving it there.`);
                    }
                    const limit = resolveLimit(companyMasterData);
                    const usedInTarget = await precedenceService.countLive(ClothSubType, targetScope);
                    if (limit !== null && usedInTarget >= limit) return common.returnResult(false, 403, limitMessage(limit, targetType.name));

                    changes.clothTypeId = toTypeId;
                    changes.precedence = usedInTarget + 1;
                }

                const outcome = await settle(ClothSubType.updateOne(
                    { _id: id, vendorId, clothTypeId: fromTypeId, status: { $in: LIVE_STATUSES } },
                    { $set: changes },
                    { runValidators: true }
                ));
                if (outcome.error) {
                    if (outcome.error.code === 11000) return common.returnResult(false, 409, duplicateMessage(name, targetType.name));
                    throw outcome.error;
                }

                if (isMovingType) {
                    await precedenceService.closeGap(ClothSubType, scopeOf(vendorId, fromTypeId), subType.precedence);
                } else if (precedence !== undefined) {
                    await precedenceService.moveTo(ClothSubType, targetScope, subType, precedence, userId);
                }

                const saved = await findLiveSubType(vendorId, id);
                return common.returnResult(true, 200, isMovingType ? `Sub type updated and moved to "${targetType.name}"` : 'Sub type updated successfully', { subType: saved });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// One step up / down within its type.
const moveClothSubType = async (vendorId, id, direction, userId) => {
    try {
        const current = await findLiveSubType(vendorId, id, { _id: 1, clothTypeId: 1 });
        if (!current) return subTypeNotFound();
        const typeId = String(current.clothTypeId);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId, typeId)], async () => {
            try {
                const subType = await findLiveSubType(vendorId, id, { _id: 1, clothTypeId: 1, precedence: 1 });
                if (!subType || String(subType.clothTypeId) !== typeId) return subTypeNotFound();

                const result = await precedenceService.moveByStep(ClothSubType, scopeOf(vendorId, typeId), subType, direction, userId);
                if (!result.moved) {
                    return common.returnResult(false, 400, direction === 'up' ? 'This sub type is already first.' : 'This sub type is already last.');
                }
                return common.returnResult(true, 200, `Sub type moved ${direction}`, { precedence: result.precedence });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Activating needs an active parent type - checked under the type's sub type
// lock, which deactivating the type also holds.
const activateClothSubType = async (vendorId, id, userId) => {
    try {
        const current = await findLiveSubType(vendorId, id, { _id: 1, clothTypeId: 1 });
        if (!current) return subTypeNotFound();
        const typeId = String(current.clothTypeId);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId, typeId)], async () => {
            try {
                const type = await clothTypeService.findLiveType(vendorId, typeId, TYPE_PROJECTION);
                if (!type) return subTypeNotFound();
                if (type.status !== 'A') {
                    return common.returnResult(false, 409, `"${type.name}" is inactive. Activate it before activating its sub types.`);
                }

                const result = await common.activateDocument(ClothSubType, vendorId, id, userId);
                if (!result.isSuccess) return result.statusCode === 404 ? subTypeNotFound() : result;
                const message = result.meta.changed ? 'Sub type marked active' : 'Sub type is already active';
                return common.returnResult(true, 200, message, { status: 'A', changed: result.meta.changed });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

const deactivateClothSubType = async (vendorId, id, userId) => {
    try {
        const result = await common.deactivateDocument(ClothSubType, vendorId, id, userId);
        if (!result.isSuccess) return result.statusCode === 404 ? subTypeNotFound() : result;
        const message = result.meta.changed ? 'Sub type marked inactive' : 'Sub type is already inactive';
        return common.returnResult(true, 200, message, { status: 'I', changed: result.meta.changed });
    } catch (err) {
        throw err;
    }
};

// Soft delete; the sub types below it move up one and the name is freed.
const deleteClothSubType = async (vendorId, id, userId) => {
    try {
        const current = await findLiveSubType(vendorId, id, { _id: 1, clothTypeId: 1 });
        if (!current) return subTypeNotFound();
        const typeId = String(current.clothTypeId);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId, typeId)], async () => {
            try {
                const deleted = await ClothSubType.findOneAndUpdate(
                    { _id: id, vendorId, clothTypeId: typeId, status: { $in: LIVE_STATUSES } },
                    { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() }, $unset: { nameKey: 1 } },
                    { projection: { _id: 1, precedence: 1 }, lean: true }
                );
                if (!deleted) return subTypeNotFound();

                await precedenceService.closeGap(ClothSubType, scopeOf(vendorId, typeId), deleted.precedence);
                return common.returnResult(true, 200, 'Sub type deleted successfully');
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Every live (active + inactive) sub type of one type, in the vendor's order -
// for the type's edit form. Small: at most the per-type limit.
const listLiveSubTypesOfType = async (vendorId, typeId) => {
    try {
        if (!common.validateObjectId(typeId).valid) return [];
        return await ClothSubType.find(
            { ...scopeOf(vendorId, typeId), status: { $in: LIVE_STATUSES } },
            { _id: 1, name: 1, price: 1, precedence: 1, status: 1 }
        ).sort({ precedence: 1, _id: 1 }).lean();
    } catch (err) {
        throw err;
    }
};

export default {
    resolveLimit,
    listLiveSubTypesOfType,
    fetchUsage,
    fetchClothSubTypes,
    fetchClothSubTypeById,
    createClothSubType,
    updateClothSubType,
    moveClothSubType,
    activateClothSubType,
    deactivateClothSubType,
    deleteClothSubType
};
