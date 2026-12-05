import DesignationMaster, { DESIGNATION_LIMIT_WHEN_MISSING } from '../models/DesignationMaster.js';
import User from '../models/User.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const PROJECTION = { name: 1, code: 1, description: 1, precedence: 1, status: 1, createdAt: 1, updatedAt: 1 };

const SORTS = {
    precedence: { precedence: 1, _id: 1 },
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    codeAsc: { codeKey: 1, _id: 1 },
    codeDesc: { codeKey: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

// How many of a designation's users are named in the deactivate / delete warning.
const DESIGNATION_USERS_PREVIEW_LIMIT = 10;

const toNameKey = (name) => {
    try {
        return name.toLowerCase();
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

// The ordered list: all of this vendor's designations.
const scopeOf = (vendorId) => {
    try {
        return { vendorId };
    } catch (err) {
        throw err;
    }
};

const lockOf = (vendorId) => {
    try {
        return { Model: DesignationMaster, scope: scopeOf(vendorId) };
    } catch (err) {
        throw err;
    }
};

const duplicateNameMessage = (name) => {
    try {
        return `A designation named "${name}" already exists.`;
    } catch (err) {
        throw err;
    }
};

const duplicateCodeMessage = (code) => {
    try {
        return `A designation with the code "${code}" already exists.`;
    } catch (err) {
        throw err;
    }
};

// The 409 for a duplicate-key error from the unique indexes (a race the
// exists() checks could not see), or null for any other error.
const duplicateKeyResult = (error, name, code) => {
    try {
        if (error?.code !== 11000) return null;
        const message = error.keyPattern?.codeKey ? duplicateCodeMessage(code) : duplicateNameMessage(name);
        return common.returnResult(false, 409, message);
    } catch (err) {
        throw err;
    }
};

// Name and code must both be free among this vendor's live records
// (excludeId = the record being edited). Returns the 409 result, or null.
const findDuplicate = async (vendorId, nameKey, codeKey, name, code, excludeId = null) => {
    try {
        const others = excludeId ? { _id: { $ne: excludeId } } : {};
        const [nameTaken, codeTaken] = await Promise.all([
            DesignationMaster.exists({ vendorId, nameKey, ...others }),
            DesignationMaster.exists({ vendorId, codeKey, ...others })
        ]);
        if (nameTaken) return common.returnResult(false, 409, duplicateNameMessage(name));
        if (codeTaken) return common.returnResult(false, 409, duplicateCodeMessage(code));
        return null;
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.numberOfDesignationAllowed: null = unlimited; missing (the
// platform owner has not set it) = 0, no designation can be created.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfDesignationAllowed;
        return limit === undefined ? DESIGNATION_LIMIT_WHEN_MISSING : limit;
    } catch (err) {
        throw err;
    }
};

const limitReachedResult = (limit) => {
    try {
        if (limit === 0) {
            return common.returnResult(false, 403, 'Your plan does not include any designations. Contact support to raise the limit.');
        }
        return common.returnResult(false, 403, `You can create at most ${limit} designation(s). Delete one or contact support to raise the limit.`);
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await precedenceService.countLive(DesignationMaster, scopeOf(vendorId));
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Designation usage fetched successfully', { usage: { used, limit, remaining } });
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} query - validated listDesignationsQuerySchema
 */
const fetchDesignations = async (vendorId, companyMasterData, { page, limit, search, status, sortBy, fromDate, toDate }) => {
    try {
        const filter = {};
        if (search) {
            const pattern = escapeRegex(search);
            // nameKey is lower-cased, codeKey upper-cased - match each as stored.
            filter.$or = [
                { nameKey: { $regex: pattern.toLowerCase() } },
                { codeKey: { $regex: pattern.toUpperCase() } }
            ];
        }
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        // getDocuments always adds vendorId and the status rule on top of filter.
        const [listResult, usageResult] = await Promise.all([
            common.getDocuments(DesignationMaster, vendorId, filter, {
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
        return common.returnResult(true, 200, 'Designations fetched successfully', {
            designations: documents,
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

// One live designation of this vendor, or null.
const findLiveDesignation = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await DesignationMaster.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

const fetchDesignationById = async (vendorId, id) => {
    try {
        const designation = await findLiveDesignation(vendorId, id);
        if (!designation) return common.returnResult(false, 404, 'Designation not found.');
        return common.returnResult(true, 200, 'Designation fetched successfully', { designation });
    } catch (err) {
        throw err;
    }
};

// Live (active + inactive) users holding this designation.
const usersFilter = (vendorId, designationId) => {
    try {
        return { vendorId, designationIds: designationId, status: { $in: LIVE_STATUSES } };
    } catch (err) {
        throw err;
    }
};

/**
 * Who holds this designation - shown before it is deactivated or deleted:
 * the number of users and the first few of them by name.
 */
const fetchDesignationUsers = async (vendorId, id) => {
    try {
        const designation = await findLiveDesignation(vendorId, id, { _id: 1, name: 1 });
        if (!designation) return common.returnResult(false, 404, 'Designation not found.');

        const filter = usersFilter(vendorId, designation._id);
        const [userCount, users] = await Promise.all([
            User.countDocuments(filter),
            User.find(filter, { _id: 0, name: 1 }).sort({ name: 1 }).limit(DESIGNATION_USERS_PREVIEW_LIMIT).lean()
        ]);
        return common.returnResult(true, 200, 'Designation users fetched successfully', {
            designationName: designation.name,
            userCount,
            users
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Every live designation of this vendor ({ _id, name, code, status }), in
 * the vendor's order - for the Users module (form, filter, list).
 */
const fetchDesignationOptions = async (vendorId) => {
    try {
        const designations = await DesignationMaster.find(
            { vendorId, status: { $in: LIVE_STATUSES } },
            { _id: 1, name: 1, code: 1, status: 1 }
        ).sort(SORTS.precedence).lean();
        return common.returnResult(true, 200, 'Designations fetched successfully', { designations });
    } catch (err) {
        throw err;
    }
};

/**
 * New designation at `precedence` (missing / past the end = last). The
 * limit, the name / code checks and the numbering run under the list lock,
 * so simultaneous creates can neither pass the limit nor share a position.
 */
const createDesignation = async (vendorId, companyMasterData, { name, code, description, precedence }, userId) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const scope = scopeOf(vendorId);
        const nameKey = toNameKey(name);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const used = await precedenceService.countLive(DesignationMaster, scope);
                if (limit !== null && used >= limit) return limitReachedResult(limit);

                const duplicate = await findDuplicate(vendorId, nameKey, code, name, code);
                if (duplicate) return duplicate;

                const position = precedenceService.insertPosition(precedence, used);
                await precedenceService.openGap(DesignationMaster, scope, position);

                const now = new Date();
                const created = await settle(DesignationMaster.create({
                    vendorId,
                    name,
                    nameKey,
                    code,
                    codeKey: code,
                    description,
                    precedence: position,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (created.error) {
                    // Undo the room made for it.
                    await precedenceService.closeGap(DesignationMaster, scope, position);
                    const duplicateResult = duplicateKeyResult(created.error, name, code);
                    if (duplicateResult) return duplicateResult;
                    throw created.error;
                }

                const { _id, status, createdAt, updatedAt } = created.value;
                return common.returnResult(true, 201, 'Designation created successfully', {
                    designation: { _id, name, code, description, precedence: position, status, createdAt, updatedAt }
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
 * Replaces name, code and description and, when `precedence` is given,
 * moves the record there (past the end = last; the rows in between shift).
 */
const updateDesignation = async (vendorId, id, { name, code, description, precedence }, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid designation id.');
        const nameKey = toNameKey(name);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveDesignation(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Designation not found.');

                const duplicate = await findDuplicate(vendorId, nameKey, code, name, code, id);
                if (duplicate) return duplicate;

                const updated = await settle(DesignationMaster.updateOne(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { name, nameKey, code, codeKey: code, description, updatedBy: userId || null } },
                    { runValidators: true }
                ));
                if (updated.error) {
                    const duplicateResult = duplicateKeyResult(updated.error, name, code);
                    if (duplicateResult) return duplicateResult;
                    throw updated.error;
                }

                if (precedence !== undefined) {
                    await precedenceService.moveTo(DesignationMaster, scopeOf(vendorId), current, precedence, userId);
                }

                const designation = await findLiveDesignation(vendorId, id);
                return common.returnResult(true, 200, 'Designation updated successfully', { designation });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// One step up / down in the vendor's order.
const moveDesignation = async (vendorId, id, direction, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid designation id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveDesignation(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Designation not found.');

                const result = await precedenceService.moveByStep(DesignationMaster, scopeOf(vendorId), current, direction, userId);
                if (!result.moved) {
                    return common.returnResult(false, 400, direction === 'up' ? 'This designation is already first.' : 'This designation is already last.');
                }
                return common.returnResult(true, 200, `Designation moved ${direction}`, { precedence: result.precedence });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * status: 'A' (activate) or 'I' (deactivate). Neither changes the live count
 * or the order. Users keep an inactive designation (shown as inactive); it
 * cannot be newly given until it is active again.
 * meta.affectedUsers - users holding it (deactivate only).
 */
const changeDesignationStatus = async (vendorId, id, status, userId) => {
    try {
        const result = status === 'A'
            ? await common.activateDocument(DesignationMaster, vendorId, id, userId)
            : await common.deactivateDocument(DesignationMaster, vendorId, id, userId);
        if (!result.isSuccess) {
            return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Designation not found.' : result.message);
        }

        const label = status === 'A' ? 'active' : 'inactive';
        const affectedUsers = status === 'I' && result.meta.changed
            ? await User.countDocuments(usersFilter(vendorId, id))
            : 0;
        let message = result.meta.changed ? `Designation marked ${label}` : `Designation is already ${label}`;
        if (affectedUsers > 0) message = `${message} - ${affectedUsers} user(s) keep it, shown as inactive`;
        return common.returnResult(true, 200, message, { status, changed: result.meta.changed, affectedUsers });
    } catch (err) {
        throw err;
    }
};

/**
 * Soft delete. nameKey / codeKey are removed so the unique indexes free the
 * name and code, the records below it move up one, and it is taken off every
 * user who had it. meta.affectedUsers - how many users had it.
 */
const deleteDesignation = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid designation id.');

        const result = await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const deleted = await DesignationMaster.findOneAndUpdate(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() }, $unset: { nameKey: 1, codeKey: 1 } },
                    { projection: { _id: 1, precedence: 1 }, lean: true }
                );
                if (!deleted) return common.returnResult(false, 404, 'Designation not found.');

                await precedenceService.closeGap(DesignationMaster, scopeOf(vendorId), deleted.precedence);
                return common.returnResult(true, 200, 'Designation deleted successfully', { deletedId: deleted._id });
            } catch (err) {
                throw err;
            }
        });
        if (!result.isSuccess) return result;

        // Every user (deleted ones too - they keep no dangling reference).
        const unassigned = await User.updateMany(
            { vendorId, designationIds: result.meta.deletedId },
            { $pull: { designationIds: result.meta.deletedId }, $set: { updatedBy: userId || null } }
        );
        const affectedUsers = unassigned.modifiedCount;
        const message = affectedUsers > 0
            ? `Designation deleted and removed from ${affectedUsers} user(s)`
            : 'Designation deleted successfully';
        return common.returnResult(true, 200, message, { affectedUsers });
    } catch (err) {
        throw err;
    }
};

export default {
    fetchUsage,
    fetchDesignations,
    fetchDesignationById,
    fetchDesignationUsers,
    fetchDesignationOptions,
    createDesignation,
    updateDesignation,
    moveDesignation,
    changeDesignationStatus,
    deleteDesignation
};
