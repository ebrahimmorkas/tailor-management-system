import Role from '../models/Role.js';
import { MODULE_PERMISSIONS } from '../models/ModuleMaster.js';
import moduleMasterService from './moduleMasterService.js';
import { isExpired } from '../utils/zonedDate.js';
import common from '../utils/common.js';

// ---------------------------------------------------------------------------
// What a staff user may do, per module ("effective permissions"):
//
//   1. every role of the user that is not expired and is active in Role
//      Master gives its modules' permissions (several roles: combined);
//   2. User.revokedPermissions takes away some of those role permissions
//      for this user only (taking away View takes away the whole module -
//      nothing can be done in a module that cannot be seen);
//   3. every extra module (permissions given directly) that is not expired
//      adds its permissions;
//   4. only modules this vendor can use right now count, and in them only
//      the operations the module offers; any operation implies View.
//
// The owner is never limited (callers treat the owner as "everything").
// ---------------------------------------------------------------------------

const PERMISSION_ORDER = new Map(MODULE_PERMISSIONS.map((permission, index) => [permission, index]));
const REQUEST_CACHE_KEY = Symbol('effectivePermissions');

// Permissions in MODULE_PERMISSIONS order, with 'view' added when any other
// one is present.
const normalizePermissions = (permissions) => {
    try {
        const set = new Set(permissions);
        if (set.size > 0) set.add('view');
        return [...set].sort((a, b) => PERMISSION_ORDER.get(a) - PERMISSION_ORDER.get(b));
    } catch (err) {
        throw err;
    }
};

const addAll = (map, key, permissions) => {
    try {
        if (!map.has(key)) map.set(key, new Set());
        const set = map.get(key);
        permissions.forEach((permission) => set.add(permission));
    } catch (err) {
        throw err;
    }
};

/**
 * The permissions each role gives, per module id string - only the modules
 * and operations available to this vendor right now.
 * @param {Object} role - lean Role ({ modules })
 * @returns {Map<string, Set<string>>}
 */
const rolePermissionsByModule = (role, moduleIndex) => {
    try {
        const result = new Map();
        (role?.modules || []).forEach((entry) => {
            const moduleId = String(entry.moduleId);
            if (!moduleIndex.assignableIds.has(moduleId)) return;
            const offered = new Set(moduleIndex.modulesById.get(moduleId)?.availablePermissions || []);
            addAll(result, moduleId, (entry.permissions || []).filter((permission) => offered.has(permission)));
        });
        return result;
    } catch (err) {
        throw err;
    }
};

/**
 * Pure calculation - see the rules at the top of this file.
 * @param {{ roles, revokedPermissions, extraModules }} access - as stored on User
 * @param {Map<string, Object>} rolesById - lean roles ({ status, modules }) by id string
 * @param {Object} moduleIndex - moduleMasterService.fetchModuleIndex
 * @param {Date} [now]
 * @returns {Map<string, string[]>} module CODE -> permissions (modules with none left out)
 */
const computeEffectivePermissions = (access, rolesById, moduleIndex, now = new Date()) => {
    try {
        const fromRoles = new Map();
        (access.roles || []).forEach((entry) => {
            if (isExpired(entry.expiryDate, now)) return;
            const role = rolesById.get(String(entry.roleId));
            if (!role || role.status !== 'A') return;
            rolePermissionsByModule(role, moduleIndex).forEach((permissions, moduleId) => addAll(fromRoles, moduleId, permissions));
        });

        (access.revokedPermissions || []).forEach((entry) => {
            const granted = fromRoles.get(String(entry.moduleId));
            if (!granted) return;
            const revoked = entry.permissions || [];
            if (revoked.includes('view')) granted.clear();
            else revoked.forEach((permission) => granted.delete(permission));
        });

        const result = new Map(fromRoles);
        (access.extraModules || []).forEach((entry) => {
            if (isExpired(entry.expiryDate, now)) return;
            const moduleId = String(entry.moduleId);
            if (!moduleIndex.assignableIds.has(moduleId)) return;
            const offered = new Set(moduleIndex.modulesById.get(moduleId)?.availablePermissions || []);
            addAll(result, moduleId, (entry.permissions || []).filter((permission) => offered.has(permission)));
        });

        const byCode = new Map();
        result.forEach((permissions, moduleId) => {
            if (permissions.size === 0) return;
            const module = moduleIndex.modulesById.get(moduleId);
            if (module) byCode.set(module.code, normalizePermissions([...permissions]));
        });
        return byCode;
    } catch (err) {
        throw err;
    }
};

/**
 * The vendor's live roles (active + inactive), by id string. Bounded by
 * CompanyMaster.numberOfRolesAllowed, so one small query.
 * @param {Array} [roleIds] - only these roles
 */
const loadRolesById = async (vendorId, roleIds = null) => {
    try {
        const filter = { vendorId, status: { $in: ['A', 'I'] } };
        if (roleIds) filter._id = { $in: roleIds };
        const roles = await Role.find(filter, { roleName: 1, status: 1, modules: 1 }).lean();
        return new Map(roles.map((role) => [String(role._id), role]));
    } catch (err) {
        throw err;
    }
};

/**
 * Effective permissions of one staff user.
 * @param {Object} user - lean User with roles / revokedPermissions / extraModules
 * @returns returnResult - meta.permissions: Map<code, string[]>
 */
const fetchUserPermissions = async (user, companyMasterData, websiteMasterData) => {
    try {
        const now = new Date();
        const activeRoleIds = (user.roles || [])
            .filter((entry) => !isExpired(entry.expiryDate, now))
            .map((entry) => entry.roleId);

        const [moduleIndex, rolesById] = await Promise.all([
            moduleMasterService.fetchModuleIndex(companyMasterData, websiteMasterData),
            activeRoleIds.length > 0 ? loadRolesById(user.vendorId, activeRoleIds) : new Map()
        ]);
        if (moduleIndex.error) return moduleIndex.error;

        const permissions = computeEffectivePermissions(user, rolesById, moduleIndex, now);
        return common.returnResult(true, 200, 'Permissions fetched successfully', { permissions });
    } catch (err) {
        throw err;
    }
};

/**
 * The signed-in user's effective permissions, worked out at most once per
 * request (several middlewares / controllers may ask).
 * @returns {Promise<Map<string, string[]>|null>} null = the owner (no limits)
 */
const getRequestPermissions = async (req) => {
    try {
        if (req.user?.role === 'owner') return null;
        if (!req[REQUEST_CACHE_KEY]) {
            req[REQUEST_CACHE_KEY] = fetchUserPermissions(req.authUser || {}, req.companyMasterData, req.websiteMasterData)
                .then((result) => {
                    if (!result.isSuccess) throw new Error(result.message);
                    return result.meta.permissions;
                });
        }
        return await req[REQUEST_CACHE_KEY];
    } catch (err) {
        throw err;
    }
};

/** Whether `permissions` (getRequestPermissions) allow `permission` in module `code`. */
const hasPermission = (permissions, code, permission) => {
    try {
        if (permissions === null) return true;
        return (permissions.get(code) || []).includes(permission);
    } catch (err) {
        throw err;
    }
};

/** Whether every permission in `inner` is also in `outer` (null outer = owner = everything). */
const isWithin = (inner, outer) => {
    try {
        if (outer === null) return true;
        for (const [code, permissions] of inner) {
            const allowed = outer.get(code) || [];
            if (!permissions.every((permission) => allowed.includes(permission))) return false;
        }
        return true;
    } catch (err) {
        throw err;
    }
};

export default {
    normalizePermissions,
    rolePermissionsByModule,
    computeEffectivePermissions,
    loadRolesById,
    fetchUserPermissions,
    getRequestPermissions,
    hasPermission,
    isWithin
};
