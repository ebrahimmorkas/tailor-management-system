import Role, { DEFAULT_ROLES_ALLOWED } from '../models/Role.js';
import User from '../models/User.js';
import { MODULE_PERMISSIONS } from '../models/ModuleMaster.js';
import moduleMasterService from './moduleMasterService.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import common from '../utils/common.js';

// Only these fields ever leave the service.
const PROJECTION = { roleName: 1, description: 1, modules: 1, status: 1, createdAt: 1, updatedAt: 1 };

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { roleNameKey: 1, _id: 1 },
    nameDesc: { roleNameKey: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 }
};

// How many of a role's users are named in the delete / deactivate warning.
const ROLE_USERS_PREVIEW_LIMIT = 10;
const PERMISSION_ORDER = new Map(MODULE_PERMISSIONS.map((permission, index) => [permission, index]));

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

const duplicateMessage = (name) => {
    try {
        return `A role named "${name}" already exists.`;
    } catch (err) {
        throw err;
    }
};

const isDuplicateName = (error) => {
    try {
        return error?.code === 11000;
    } catch (err) {
        throw err;
    }
};

// The one list create locks on, so simultaneous creates cannot pass the limit.
const roleLock = (vendorId) => {
    try {
        return { Model: Role, scope: { vendorId } };
    } catch (err) {
        throw err;
    }
};

// CompanyMaster.numberOfRolesAllowed: null = unlimited; a document written
// before the field existed (undefined) gets the model default.
const resolveLimit = (companyMasterData) => {
    try {
        const limit = companyMasterData?.numberOfRolesAllowed;
        return limit === undefined ? DEFAULT_ROLES_ALLOWED : limit;
    } catch (err) {
        throw err;
    }
};

// { used, limit, remaining } for the progress bar. limit/remaining null = unlimited.
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const limit = resolveLimit(companyMasterData);
        const used = await precedenceService.countLive(Role, { vendorId });
        const remaining = limit === null ? null : Math.max(limit - used, 0);
        return common.returnResult(true, 200, 'Role usage fetched successfully', { usage: { used, limit, remaining } });
    } catch (err) {
        throw err;
    }
};

// modulesById / assignableByCode / assignableIds - see
// moduleMasterService.fetchModuleIndex.
const loadModuleIndex = async (companyMasterData, websiteMasterData) => {
    try {
        return await moduleMasterService.fetchModuleIndex(companyMasterData, websiteMasterData);
    } catch (err) {
        throw err;
    }
};

// Permissions in MODULE_PERMISSIONS order, with 'view' added when any other
// one is chosen (an operation on something you cannot see makes no sense).
const normalizePermissions = (permissions) => {
    try {
        const set = new Set(permissions);
        if (set.size > 0) set.add('view');
        return [...set].sort((a, b) => PERMISSION_ORDER.get(a) - PERMISSION_ORDER.get(b));
    } catch (err) {
        throw err;
    }
};

/**
 * Turns the request's [{ moduleCode, permissions }] into what is stored,
 * [{ moduleId, permissions }], refusing a module this vendor cannot put in a
 * role or an operation that module does not offer.
 * @returns {{ modules } | { error }}
 */
const resolveRequestedModules = (requested, assignableByCode) => {
    try {
        const modules = [];
        for (const { moduleCode, permissions } of requested) {
            const module = assignableByCode.get(moduleCode);
            if (!module) {
                return { error: common.returnResult(false, 400, `The module "${moduleCode}" is not available for your account and cannot be added to a role.`) };
            }
            const allowed = new Set(module.availablePermissions);
            const normalized = normalizePermissions(permissions);
            const invalid = normalized.filter((permission) => !allowed.has(permission));
            if (invalid.length > 0) {
                return { error: common.returnResult(false, 400, `"${module.moduleName}" does not support: ${invalid.join(', ')}.`) };
            }
            modules.push({ moduleId: module._id, permissions: normalized });
        }
        return { modules };
    } catch (err) {
        throw err;
    }
};

/**
 * A staff user may only put in a role the permissions they hold themselves
 * (the owner may put anything). Only what the change ADDS for the role's
 * users is checked: `previous` is what the role already gave them (empty for
 * a new role or one being switched on).
 * @param {Array<{ moduleId, permissions }>} modules - resolved, as stored
 * @param {Array<{ moduleId, permissions }>} previous
 * @param {Map<string, string[]>|null} editorPermissions - null = owner
 * @returns returnResult on refusal, or null
 */
const checkGrantable = (modules, previous, editorPermissions, moduleIndex) => {
    try {
        if (editorPermissions === null) return null;
        const before = new Map(previous.map((entry) => [String(entry.moduleId), new Set(entry.permissions)]));
        const refused = [];
        modules.forEach((entry) => {
            const module = moduleIndex.modulesById.get(String(entry.moduleId));
            if (!module) return;
            const had = before.get(String(entry.moduleId)) || new Set();
            const allowed = editorPermissions.get(module.code) || [];
            if (entry.permissions.some((permission) => !had.has(permission) && !allowed.includes(permission))) {
                refused.push(module.moduleName);
            }
        });
        if (refused.length === 0) return null;
        return common.returnResult(false, 403, `You can only give permissions you have yourself. Not allowed in: ${refused.join(', ')}.`);
    } catch (err) {
        throw err;
    }
};

// A role's stored modules, readable: code, name, permissions, and whether the
// module is still available to this vendor (an expired / revoked one is kept
// but ignored). Modules no longer in the catalogue at all are left out.
const describeModules = (storedModules, moduleIndex) => {
    try {
        const assignableIds = moduleIndex.assignableIds;
        return (storedModules || [])
            .map((entry) => {
                const module = moduleIndex.modulesById.get(String(entry.moduleId));
                if (!module) return null;
                return {
                    moduleCode: module.code,
                    moduleName: module.moduleName,
                    precedence: module.precedence,
                    permissions: entry.permissions,
                    isAvailable: assignableIds.has(String(entry.moduleId))
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.precedence - b.precedence)
            .map(({ precedence, ...rest }) => rest);
    } catch (err) {
        throw err;
    }
};

const describeRole = (role, moduleIndex) => {
    try {
        const { modules, ...rest } = role;
        return { ...rest, modules: describeModules(modules, moduleIndex) };
    } catch (err) {
        throw err;
    }
};

// One live role of this vendor, or null.
const findLiveRole = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await Role.findOne({ _id: id, vendorId, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

// How many live users have this role.
const countRoleUsers = async (vendorId, roleId) => {
    try {
        return await User.countDocuments({ vendorId, 'roles.roleId': roleId, status: { $in: LIVE_STATUSES } });
    } catch (err) {
        throw err;
    }
};

// For the module form: the modules this vendor can put in a role, with the
// operations each one offers, in sidebar order.
const fetchAssignableModules = async (companyMasterData, websiteMasterData) => {
    try {
        const moduleIndex = await loadModuleIndex(companyMasterData, websiteMasterData);
        if (moduleIndex.error) return moduleIndex.error;

        const modules = [...moduleIndex.assignableByCode.values()].map((module) => ({
            moduleCode: module.code,
            moduleName: module.moduleName,
            availablePermissions: normalizePermissions(module.availablePermissions)
        }));
        return common.returnResult(true, 200, 'Assignable modules fetched successfully', { modules });
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} query - validated listRolesQuerySchema
 */
const fetchRoles = async (vendorId, companyMasterData, websiteMasterData, { page, limit, search, status, sortBy, fromDate, toDate }) => {
    try {
        const filter = {};
        if (search) filter.roleNameKey = { $regex: escapeRegex(toNameKey(search)) };
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        const [listResult, usageResult, moduleIndex] = await Promise.all([
            common.getDocuments(Role, vendorId, filter, {
                status: status === 'all' ? LIVE_STATUSES : status,
                sort: SORTS[sortBy] || SORTS.newest,
                select: PROJECTION,
                page,
                limit
            }),
            fetchUsage(vendorId, companyMasterData),
            loadModuleIndex(companyMasterData, websiteMasterData)
        ]);
        if (!listResult.isSuccess) return listResult;
        if (moduleIndex.error) return moduleIndex.error;

        const { documents, total } = listResult.meta;
        return common.returnResult(true, 200, 'Roles fetched successfully', {
            roles: documents.map((role) => describeRole(role, moduleIndex)),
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

const fetchRoleById = async (vendorId, companyMasterData, websiteMasterData, id) => {
    try {
        const [result, moduleIndex] = await Promise.all([
            common.getDocument(Role, vendorId, id, { select: PROJECTION }),
            loadModuleIndex(companyMasterData, websiteMasterData)
        ]);
        if (!result.isSuccess) return common.returnResult(false, result.statusCode, result.statusCode === 404 ? 'Role not found.' : result.message);
        if (moduleIndex.error) return moduleIndex.error;
        return common.returnResult(true, 200, 'Role fetched successfully', { role: describeRole(result.meta.document, moduleIndex) });
    } catch (err) {
        throw err;
    }
};

/**
 * Who would lose access if this role were deactivated / deleted: the number
 * of its users, the first few of them by name, and the modules in the role.
 */
const fetchRoleUsers = async (vendorId, companyMasterData, websiteMasterData, id) => {
    try {
        const role = await findLiveRole(vendorId, id, { _id: 1, roleName: 1, modules: 1 });
        if (!role) return common.returnResult(false, 404, 'Role not found.');

        const filter = { vendorId, 'roles.roleId': role._id, status: { $in: LIVE_STATUSES } };
        const [userCount, users, moduleIndex] = await Promise.all([
            User.countDocuments(filter),
            User.find(filter, { _id: 0, name: 1 }).sort({ name: 1 }).limit(ROLE_USERS_PREVIEW_LIMIT).lean(),
            loadModuleIndex(companyMasterData, websiteMasterData)
        ]);
        if (moduleIndex.error) return moduleIndex.error;

        return common.returnResult(true, 200, 'Role users fetched successfully', {
            roleName: role.roleName,
            userCount,
            users,
            modules: describeModules(role.modules, moduleIndex).map((module) => module.moduleName)
        });
    } catch (err) {
        throw err;
    }
};

/**
 * New active role. The limit and the name check run under the role list
 * lock, so simultaneous creates cannot pass the limit.
 */
const createRole = async (vendorId, companyMasterData, websiteMasterData, { roleName, description, modules }, userId, editorPermissions = null) => {
    try {
        const moduleIndex = await loadModuleIndex(companyMasterData, websiteMasterData);
        if (moduleIndex.error) return moduleIndex.error;

        const resolved = resolveRequestedModules(modules, moduleIndex.assignableByCode);
        if (resolved.error) return resolved.error;

        const refused = checkGrantable(resolved.modules, [], editorPermissions, moduleIndex);
        if (refused) return refused;

        const limit = resolveLimit(companyMasterData);
        const roleNameKey = toNameKey(roleName);

        return await precedenceService.withScopeLocks(vendorId, [roleLock(vendorId)], async () => {
            try {
                if (await Role.exists({ vendorId, roleNameKey })) {
                    return common.returnResult(false, 409, duplicateMessage(roleName));
                }

                const used = await precedenceService.countLive(Role, { vendorId });
                if (limit !== null && used >= limit) {
                    return common.returnResult(false, 403, `You can create at most ${limit} role(s). Delete one or contact support to raise the limit.`);
                }

                const now = new Date();
                const outcome = await settle(Role.create({
                    vendorId,
                    roleName,
                    roleNameKey,
                    description,
                    modules: resolved.modules,
                    status: 'A',
                    createdBy: userId || null,
                    activeMarkedBy: userId || null,
                    activeMarkedDate: now
                }));
                if (outcome.error) {
                    if (isDuplicateName(outcome.error)) return common.returnResult(false, 409, duplicateMessage(roleName));
                    throw outcome.error;
                }

                const { _id, status, createdAt, updatedAt } = outcome.value;
                const role = { _id, roleName, description, modules: resolved.modules, status, createdAt, updatedAt };
                return common.returnResult(true, 201, 'Role created successfully', { role: describeRole(role, moduleIndex) });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Replaces the role's name, description, modules and status. A module the
 * role already has but that is no longer available to the vendor (expired /
 * revoked) cannot be edited and is kept exactly as it was.
 * meta.affectedUsers - users of a role just made inactive (they lose access).
 */
const updateRole = async (vendorId, companyMasterData, websiteMasterData, id, { roleName, description, modules, status }, userId, editorPermissions = null) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid role id.');

        const [current, moduleIndex] = await Promise.all([
            findLiveRole(vendorId, id, { _id: 1, status: 1, modules: 1 }),
            loadModuleIndex(companyMasterData, websiteMasterData)
        ]);
        if (!current) return common.returnResult(false, 404, 'Role not found.');
        if (moduleIndex.error) return moduleIndex.error;

        // Unavailable modules: kept as stored, and a request entry for one of
        // them is ignored (the form shows them read-only and may send them back).
        const assignableIds = moduleIndex.assignableIds;
        const keptModules = (current.modules || []).filter((entry) => !assignableIds.has(String(entry.moduleId)));
        const keptCodes = new Set(keptModules.map((entry) => moduleIndex.modulesById.get(String(entry.moduleId))?.code).filter(Boolean));
        const requested = modules.filter((entry) => !keptCodes.has(entry.moduleCode));

        const resolved = resolveRequestedModules(requested, moduleIndex.assignableByCode);
        if (resolved.error) return resolved.error;

        // Only an active role gives access - an inactive one grants nothing
        // until it is switched on (which is checked then).
        if (status === 'A') {
            const refused = checkGrantable(resolved.modules, current.status === 'A' ? current.modules || [] : [], editorPermissions, moduleIndex);
            if (refused) return refused;
        }

        const roleNameKey = toNameKey(roleName);
        if (await Role.exists({ vendorId, roleNameKey, _id: { $ne: id } })) {
            return common.returnResult(false, 409, duplicateMessage(roleName));
        }

        const now = new Date();
        const changes = {
            roleName,
            roleNameKey,
            description,
            modules: [...resolved.modules, ...keptModules],
            updatedBy: userId || null
        };
        const statusChanged = status !== current.status;
        if (statusChanged && status === 'A') Object.assign(changes, { status: 'A', activeMarkedBy: userId || null, activeMarkedDate: now });
        if (statusChanged && status === 'I') Object.assign(changes, { status: 'I', inActiveMarkedBy: userId || null, inActiveMarkedDate: now });

        const outcome = await settle(Role.findOneAndUpdate(
            { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
            { $set: changes },
            { returnDocument: 'after', runValidators: true, projection: PROJECTION, lean: true }
        ));
        if (outcome.error) {
            if (isDuplicateName(outcome.error)) return common.returnResult(false, 409, duplicateMessage(roleName));
            throw outcome.error;
        }
        if (!outcome.value) return common.returnResult(false, 404, 'Role not found.');

        const affectedUsers = statusChanged && status === 'I' ? await countRoleUsers(vendorId, current._id) : 0;
        const message = affectedUsers > 0
            ? `Role updated and marked inactive - ${affectedUsers} user(s) with this role lost access to its modules`
            : 'Role updated successfully';
        return common.returnResult(true, 200, message, { role: describeRole(outcome.value, moduleIndex), affectedUsers });
    } catch (err) {
        throw err;
    }
};

/**
 * Soft delete. The name is freed, and the role is taken off its users
 * (removed from User.roles) - they lose access to its modules.
 * meta.affectedUsers - how many users had it.
 */
const deleteRole = async (vendorId, id, userId) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid role id.');

        const deleted = await Role.findOneAndUpdate(
            { _id: id, vendorId, status: { $in: LIVE_STATUSES } },
            { $set: { status: 'D', deletedBy: userId || null, deletedAt: new Date() }, $unset: { roleNameKey: 1 } },
            { projection: { _id: 1 }, lean: true }
        );
        if (!deleted) return common.returnResult(false, 404, 'Role not found.');

        const unassigned = await User.updateMany(
            { vendorId, 'roles.roleId': deleted._id, status: { $in: LIVE_STATUSES } },
            { $pull: { roles: { roleId: deleted._id } }, $set: { updatedBy: userId || null } }
        );
        const affectedUsers = unassigned.modifiedCount;
        const message = affectedUsers > 0
            ? `Role deleted - ${affectedUsers} user(s) with this role lost access to its modules`
            : 'Role deleted successfully';
        return common.returnResult(true, 200, message, { affectedUsers });
    } catch (err) {
        throw err;
    }
};

export default {
    fetchUsage,
    fetchAssignableModules,
    fetchRoles,
    fetchRoleById,
    fetchRoleUsers,
    createRole,
    updateRole,
    deleteRole
};
