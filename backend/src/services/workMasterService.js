import WorkMaster, { DEFAULT_WORKS_ALLOWED } from '../models/WorkMaster.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const PROJECTION = { name: 1, description: 1, workLocation: 1, precedence: 1, status: 1, createdAt: 1, updatedAt: 1 };

const SORTS = {
    precedence: { precedence: 1, _id: 1 },
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { nameKey: 1, _id: 1 },
    nameDesc: { nameKey: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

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

// The ordered list: all of this vendor's works.
const scopeOf = (vendorId) => {
    try {
        return { vendorId };
    } catch (err) {
        throw err;
    }
};

const lockOf = (vendorId) => {
    try {
        return { Model: WorkMaster, scope: scopeOf(vendorId) };
    } catch (err) {
        throw err;
    }
};

const duplicateNameResult = (name) => {
    try {
        return common.returnResult(false, 409, `A work named "${name}" already exists.`);
    } catch (err) {
        throw err;
    }
};

// Name must be free among this vendor's live works (excludeId = the work
// being edited). Returns the 409 result, or null.
const findDuplicate = async (vendorId, nameKey, name, excludeId = null) => {
    try {
        const others = excludeId ? { _id: { $ne: excludeId } } : {};
        const taken = await WorkMaster.exists({ vendorId, nameKey, ...others });
        return taken ? duplicateNameResult(name) : null;
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.numberOfWorksAllowed: null = unlimited; missing (written
// before the field existed) = the model default.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfWorksAllowed;
        return limit === undefined ? DEFAULT_WORKS_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

const limitReachedResult = (limit) => {
    try {
        if (limit === 0) {
            return common.returnResult(false, 403, 'Your plan does not include any works. Contact support to raise the limit.');
        }
        return common.returnResult(false, 403, `You can create at most ${limit} work(s). Delete one or contact support to raise the limit.`);
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await precedenceService.countLive(WorkMaster, scopeOf(vendorId));
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Work usage fetched successfully', { usage: { used, limit, remaining } });
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} query - validated listWorksQuerySchema
 */
const fetchWorks = async (vendorId, companyMasterData, { page, limit, search, status, workLocation, sortBy, fromDate, toDate }) => {
    try {
        const filter = {};
        // nameKey is lower-cased - match it as stored.
        if (search) filter.nameKey = { $regex: escapeRegex(search).toLowerCase() };
        if (workLocation && workLocation !== 'all') filter.workLocation = workLocation;
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        // getDocuments always adds vendorId and the status rule on top of filter.
        const [listResult, usageResult] = await Promise.all([
            common.getDocuments(WorkMaster, vendorId, filter, {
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
        return common.returnResult(true, 200, 'Works fetched successfully', {
            works: documents,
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

// One live work of this vendor, or null.
const findLiveWork = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await WorkMaster.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

const fetchWorkById = async (vendorId, id) => {
    try {
        const work = await findLiveWork(vendorId, id);
        if (!work) return common.returnResult(false, 404, 'Work not found.');
        return common.returnResult(true, 200, 'Work fetched successfully', { work });
    } catch (err) {
        throw err;
    }
};

/**
 * New work at `precedence` (missing / past the end = last). The limit, the
 * name check and the numbering run under the list lock, so simultaneous
 * creates can neither pass the limit nor share a precedence.
 */
const createWork = async (vendorId, companyMasterData, { name, description, workLocation, precedence }, userId) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const scope = scopeOf(vendorId);
        const nameKey = toNameKey(name);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const used = await precedenceService.countLive(WorkMaster, scope);
                if (limit !== null && used >= limit) return limitReachedResult(limit);

                const duplicate = await findDuplicate(vendorId, nameKey, name);
                if (duplicate) return duplicate;

                const position = precedenceService.insertPosition(precedence, used);
                await precedenceService.openGap(WorkMaster, scope, position);

                const now = new Date();
                const created = await settle(WorkMaster.create({
                    vendorId,
                    name,
                    nameKey,
                    description,
                    workLocation,
                    precedence: position,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (created.error) {
                    // Undo the room made for it.
                    await precedenceService.closeGap(WorkMaster, scope, position);
                    if (created.error?.code === 11000) return duplicateNameResult(name);
                    throw created.error;
                }

                const { _id, status, createdAt, updatedAt } = created.value;
                return common.returnResult(true, 201, 'Work created successfully', {
                    work: { _id, name, description, workLocation, precedence: position, status, createdAt, updatedAt }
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
 * Replaces name, description and work location and, when `precedence` is
 * given, moves the work there (past the end = last; the rows in between shift).
 */
const updateWork = async (vendorId, id, { name, description, workLocation, precedence }, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid work id.');
        const nameKey = toNameKey(name);

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveWork(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Work not found.');

                const duplicate = await findDuplicate(vendorId, nameKey, name, id);
                if (duplicate) return duplicate;

                const updated = await settle(WorkMaster.updateOne(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { name, nameKey, description, workLocation, updatedBy: userId || null } },
                    { runValidators: true }
                ));
                if (updated.error) {
                    if (updated.error?.code === 11000) return duplicateNameResult(name);
                    throw updated.error;
                }

                if (precedence !== undefined) {
                    await precedenceService.moveTo(WorkMaster, scopeOf(vendorId), current, precedence, userId);
                }

                const work = await findLiveWork(vendorId, id);
                return common.returnResult(true, 200, 'Work updated successfully', { work });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// One step up / down in the vendor's order.
const moveWork = async (vendorId, id, direction, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid work id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const current = await findLiveWork(vendorId, id, { _id: 1, precedence: 1 });
                if (!current) return common.returnResult(false, 404, 'Work not found.');

                const result = await precedenceService.moveByStep(WorkMaster, scopeOf(vendorId), current, direction, userId);
                if (!result.moved) {
                    return common.returnResult(false, 400, direction === 'up' ? 'This work is already first.' : 'This work is already last.');
                }
                return common.returnResult(true, 200, `Work moved ${direction}`, { precedence: result.precedence });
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
 * or the order.
 */
const changeWorkStatus = async (vendorId, id, status, userId) => {
    try {
        const result = status === 'A'
            ? await common.activateDocument(WorkMaster, vendorId, id, userId)
            : await common.deactivateDocument(WorkMaster, vendorId, id, userId);
        if (!result.isSuccess) {
            return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Work not found.' : result.message);
        }

        const label = status === 'A' ? 'active' : 'inactive';
        const message = result.meta.changed ? `Work marked ${label}` : `Work is already ${label}`;
        return common.returnResult(true, 200, message, { status, changed: result.meta.changed });
    } catch (err) {
        throw err;
    }
};

/**
 * Soft delete. nameKey is removed so the unique index frees the name, and
 * the works below it move up one.
 */
const deleteWork = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid work id.');

        return await precedenceService.withScopeLocks(vendorId, [lockOf(vendorId)], async () => {
            try {
                const deleted = await WorkMaster.findOneAndUpdate(
                    { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
                    { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() }, $unset: { nameKey: 1 } },
                    { projection: { _id: 1, precedence: 1 }, lean: true }
                );
                if (!deleted) return common.returnResult(false, 404, 'Work not found.');

                await precedenceService.closeGap(WorkMaster, scopeOf(vendorId), deleted.precedence);
                return common.returnResult(true, 200, 'Work deleted successfully');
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
    fetchWorks,
    fetchWorkById,
    createWork,
    updateWork,
    moveWork,
    changeWorkStatus,
    deleteWork
};
