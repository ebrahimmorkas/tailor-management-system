import bcrypt from 'bcryptjs';
import User, {
    DEFAULT_USERS_ALLOWED,
    DEFAULT_SUB_MODULES_ALLOWED_TO_ASSIGN,
    DEFAULT_SUB_MODULES_ALLOWED_AT_ONE_TIME,
    LIVE_USER_STATUSES
} from '../models/User.js';
import RefreshToken from '../models/RefreshToken.js';
import DesignationMaster from '../models/DesignationMaster.js';
import userAccessService from './userAccessService.js';
import moduleMasterService from './moduleMasterService.js';
import precedenceService, { LIVE_STATUSES, settle } from './common/precedenceService.js';
import { DEFAULT_TIMEZONE, endOfDay, todayString, toDayString, isExpired } from '../utils/zonedDate.js';
import common from '../utils/common.js';

// ---------------------------------------------------------------------------
// Users module: the vendor's staff accounts and their access.
//
// Only role 'staff' users are ever listed or changed here - the owner never
// appears. A user's access is stored as (see models/User.js):
//   roles              [{ roleId, expiryDate }]
//   revokedPermissions [{ moduleId, permissions }]  - taken off what the roles give
//   extraModules       [{ moduleId, permissions, expiryDate }] - given directly
// and worked out by userAccessService.
//
// Rules:
//   - an expiry date is a whole day in the vendor's timezone (12 Dec = usable
//     all of 12 Dec, not on 13 Dec); a new or changed one cannot be in the past;
//   - an inactive role cannot be newly given (one already held is kept);
//   - a staff user managing users may only give permissions they hold, and
//     may only manage users whose access is within their own (the owner may
//     do anything);
//   - nobody changes, deactivates or deletes their own account here;
//   - designations (Designation Master) are labels only - they never change
//     access. They can be given only while the DESIGNATION_MASTER module is
//     available to the vendor (assigned + switched on platform-wide - the
//     vendor's own flag may be off), only active ones can be newly given (an
//     inactive one already held is kept), and while the module is not
//     available the user's designations are left exactly as stored;
//   - limits (CompanyMaster, null = unlimited): numberOfUsersAllowed (staff,
//     active + inactive), numberOfSubModulesAllowedToAssigned (users holding
//     unexpired extra modules), numberOfSubModulesAllowedToAssignedAtOneTime
//     (unexpired extra modules per user).
// ---------------------------------------------------------------------------

const STAFF = 'staff';
const DESIGNATION_MODULE = 'DESIGNATION_MASTER';
// The vendor's timezone for expiry dates (the platform has one timezone today).
const VENDOR_TIMEZONE = DEFAULT_TIMEZONE;
const getSaltRounds = () => Number(process.env.SALT_ROUNDS) || 12;

// Only these fields ever leave the service.
const PROJECTION = {
    name: 1,
    email: 1,
    phone_no: 1,
    status: 1,
    roles: 1,
    extraModules: 1,
    revokedPermissions: 1,
    designationIds: 1,
    lastLoginAt: 1,
    createdAt: 1,
    updatedAt: 1
};
const ACCESS_PROJECTION = { roles: 1, extraModules: 1, revokedPermissions: 1, designationIds: 1, status: 1 };

const SORTS = {
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    nameAsc: { name: 1, _id: 1 },
    nameDesc: { name: -1, _id: -1 },
    recentlyUpdated: { updatedAt: -1, _id: -1 },
    lastLogin: { lastLoginAt: -1, _id: -1 }
};
// Case-insensitive name order.
const NAME_COLLATION = { locale: 'en', strength: 2 };

const EMPTY_ACCESS = { roles: [], extraModules: [], revokedPermissions: [] };

const escapeRegex = (text) => {
    try {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } catch (err) {
        throw err;
    }
};

// A CompanyMaster limit: null = unlimited; a document written before the
// field existed (undefined) gets the model default.
const resolveLimit = (companyMasterData, field, fallback) => {
    try {
        const limit = companyMasterData?.[field];
        return limit === undefined ? fallback : limit;
    } catch (err) {
        throw err;
    }
};

const toUsage = (used, limit) => {
    try {
        return { used, limit, remaining: limit === null ? null : Math.max(limit - used, 0) };
    } catch (err) {
        throw err;
    }
};

// Users can be created / changed only while Role Master is on in both
// masters (MODULE_WRITE_FLAG.USERS); listing never depends on it.
const isWriteEnabled = (companyMasterData, websiteMasterData) => {
    try {
        return moduleMasterService.isModuleFeatureEnabled('USERS', websiteMasterData, companyMasterData);
    } catch (err) {
        throw err;
    }
};

// The vendor's "admin may change a user's password" feature, in both masters.
const canChangePassword = (companyMasterData, websiteMasterData) => {
    try {
        const flag = 'isPasswordChangeFeatureByAdminAllowed';
        return !!(websiteMasterData?.[flag] && companyMasterData?.[flag]);
    } catch (err) {
        throw err;
    }
};

// Mongo filter part: at least one extra module that has not expired.
const liveExtraModuleMatch = (now) => {
    try {
        return { $elemMatch: { $or: [{ expiryDate: null }, { expiryDate: { $gt: now } }] } };
    } catch (err) {
        throw err;
    }
};

const countLiveExtraModules = (extraModules, now) => {
    try {
        return (extraModules || []).filter((entry) => !isExpired(entry.expiryDate, now)).length;
    } catch (err) {
        throw err;
    }
};

// The one list create / update lock on, so simultaneous requests cannot pass
// the limits or the duplicate checks.
const userLock = (vendorId) => {
    try {
        return { Model: User, scope: { vendorId, role: STAFF } };
    } catch (err) {
        throw err;
    }
};

const countStaff = async (vendorId) => {
    try {
        return await User.countDocuments({ vendorId, role: STAFF, status: { $in: LIVE_STATUSES } });
    } catch (err) {
        throw err;
    }
};

// Live staff users holding at least one unexpired extra module (optionally not counting one user).
const countUsersWithExtraModules = async (vendorId, now, excludeUserId = null) => {
    try {
        const filter = { vendorId, role: STAFF, status: { $in: LIVE_STATUSES }, extraModules: liveExtraModuleMatch(now) };
        if (excludeUserId) filter._id = { $ne: excludeUserId };
        return await User.countDocuments(filter);
    } catch (err) {
        throw err;
    }
};

/**
 * Usage against every Users limit.
 * @returns returnResult - meta.usage { users, extraModules: { used, limit, remaining, perUserLimit } }
 */
const fetchUsage = async (vendorId, companyMasterData) => {
    try {
        const now = new Date();
        const [staff, withExtras] = await Promise.all([
            countStaff(vendorId),
            countUsersWithExtraModules(vendorId, now)
        ]);
        const usage = {
            users: toUsage(staff, resolveLimit(companyMasterData, 'numberOfUsersAllowed', DEFAULT_USERS_ALLOWED)),
            extraModules: {
                ...toUsage(withExtras, resolveLimit(companyMasterData, 'numberOfSubModulesAllowedToAssigned', DEFAULT_SUB_MODULES_ALLOWED_TO_ASSIGN)),
                perUserLimit: resolveLimit(companyMasterData, 'numberOfSubModulesAllowedToAssignedAtOneTime', DEFAULT_SUB_MODULES_ALLOWED_AT_ONE_TIME)
            }
        };
        return common.returnResult(true, 200, 'User usage fetched successfully', { usage });
    } catch (err) {
        throw err;
    }
};

// Every live designation of the vendor, in the vendor's order, by id string.
const loadDesignationsById = async (vendorId) => {
    try {
        const designations = await DesignationMaster.find(
            { vendorId, status: { $in: LIVE_STATUSES } },
            { _id: 1, name: 1, code: 1, status: 1, precedence: 1 }
        ).sort({ precedence: 1, _id: 1 }).lean();
        return new Map(designations.map((designation) => [String(designation._id), designation]));
    } catch (err) {
        throw err;
    }
};

/**
 * Module index + every live role of the vendor + (only while Designation
 * Master is available to the vendor) every live designation - all small and
 * needed together.
 * designationsEnabled - DESIGNATION_MASTER assigned and switched on
 * platform-wide (the vendor's own flag may be off: designations can still be
 * given, only not created / changed).
 */
const loadContext = async (vendorId, companyMasterData, websiteMasterData) => {
    try {
        const [moduleIndex, rolesById] = await Promise.all([
            moduleMasterService.fetchModuleIndex(companyMasterData, websiteMasterData),
            userAccessService.loadRolesById(vendorId)
        ]);
        if (moduleIndex.error) return { error: moduleIndex.error };
        const designationsEnabled = moduleIndex.assignableByCode.has(DESIGNATION_MODULE);
        const designationsById = designationsEnabled ? await loadDesignationsById(vendorId) : new Map();
        return { moduleIndex, rolesById, designationsEnabled, designationsById };
    } catch (err) {
        throw err;
    }
};

// A user's designations as the API shows them, in the vendor's order. Empty
// while Designation Master is not available.
const describeDesignations = (designationIds, context) => {
    try {
        return (designationIds || [])
            .map((id) => context.designationsById.get(String(id)))
            .filter(Boolean)
            .sort((a, b) => a.precedence - b.precedence)
            .map((designation) => ({
                designationId: designation._id,
                name: designation.name,
                code: designation.code,
                status: designation.status
            }));
    } catch (err) {
        throw err;
    }
};

/**
 * The designation ids to store. `requested` undefined = keep `current`.
 * While Designation Master is not available the stored ones are always kept
 * and a non-empty request is refused.
 * @returns {{ designationIds } | { error }}
 */
const resolveDesignations = (requested, current, context) => {
    try {
        const currentIds = (current || []).map(String);
        if (!context.designationsEnabled) {
            if (requested && requested.length > 0) {
                return { error: common.returnResult(false, 403, 'Designations are not available for your account.') };
            }
            return { designationIds: current || [] };
        }
        if (requested === undefined) return { designationIds: current || [] };

        const held = new Set(currentIds);
        const designationIds = [];
        for (const id of requested) {
            const designation = context.designationsById.get(String(id));
            if (!designation) {
                return { error: common.returnResult(false, 400, 'One of the selected designations no longer exists. Reload and try again.') };
            }
            if (!held.has(String(id)) && designation.status !== 'A') {
                return { error: common.returnResult(false, 400, `The designation "${designation.name}" is inactive and cannot be given.`) };
            }
            designationIds.push(designation._id);
        }
        return { designationIds };
    } catch (err) {
        throw err;
    }
};

// Map<code, string[]> -> [{ moduleCode, moduleName, permissions }] in sidebar order.
const describePermissionMap = (permissions, moduleIndex) => {
    try {
        const byCode = moduleIndex.assignableByCode;
        return [...permissions.entries()]
            .map(([code, list]) => ({ module: byCode.get(code), list }))
            .filter(({ module }) => module)
            .sort((a, b) => a.module.precedence - b.module.precedence)
            .map(({ module, list }) => ({ moduleCode: module.code, moduleName: module.moduleName, permissions: list }));
    } catch (err) {
        throw err;
    }
};

/**
 * A user as the API shows it: details, each role / extra module with its
 * expiry (also as a "YYYY-MM-DD" day for the form), the removed permissions,
 * and the access all of it adds up to right now.
 */
const describeUser = (user, context, now, editorPermissions, editorId) => {
    try {
        const { moduleIndex, rolesById } = context;
        const moduleOf = (moduleId) => moduleIndex.modulesById.get(String(moduleId));

        const roles = (user.roles || [])
            .map((entry) => {
                const role = rolesById.get(String(entry.roleId));
                if (!role) return null;
                return {
                    roleId: entry.roleId,
                    roleName: role.roleName,
                    roleStatus: role.status,
                    expiryDate: entry.expiryDate || null,
                    expiryDay: entry.expiryDate ? toDayString(new Date(entry.expiryDate), VENDOR_TIMEZONE) : null,
                    isExpired: isExpired(entry.expiryDate, now)
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.roleName.localeCompare(b.roleName));

        const extraModules = (user.extraModules || [])
            .map((entry) => {
                const module = moduleOf(entry.moduleId);
                if (!module) return null;
                return {
                    moduleCode: module.code,
                    moduleName: module.moduleName,
                    precedence: module.precedence,
                    permissions: entry.permissions,
                    expiryDate: entry.expiryDate || null,
                    expiryDay: entry.expiryDate ? toDayString(new Date(entry.expiryDate), VENDOR_TIMEZONE) : null,
                    isExpired: isExpired(entry.expiryDate, now),
                    isAvailable: moduleIndex.assignableIds.has(String(entry.moduleId))
                };
            })
            .filter(Boolean)
            .sort((a, b) => a.precedence - b.precedence)
            .map(({ precedence, ...rest }) => rest);

        const revokedPermissions = (user.revokedPermissions || [])
            .map((entry) => {
                const module = moduleOf(entry.moduleId);
                if (!module) return null;
                return { moduleCode: module.code, moduleName: module.moduleName, permissions: entry.permissions };
            })
            .filter(Boolean);

        const effective = userAccessService.computeEffectivePermissions(user, rolesById, moduleIndex, now);
        const isSelf = !!editorId && String(editorId) === String(user._id);

        return {
            _id: user._id,
            name: user.name,
            email: user.email,
            phone_no: user.phone_no,
            status: user.status,
            roles,
            extraModules,
            revokedPermissions,
            designations: describeDesignations(user.designationIds, context),
            access: describePermissionMap(effective, moduleIndex),
            hasAccess: effective.size > 0,
            // Whether the signed-in user may edit / switch / delete this user.
            canManage: !isSelf && userAccessService.isWithin(effective, editorPermissions),
            isSelf,
            lastLoginAt: user.lastLoginAt || null,
            createdAt: user.createdAt,
            updatedAt: user.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

const sameDate = (a, b) => {
    try {
        return (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);
    } catch (err) {
        throw err;
    }
};

const samePermissions = (a, b) => {
    try {
        const left = new Set(a || []);
        const right = new Set(b || []);
        return left.size === right.size && [...left].every((permission) => right.has(permission));
    } catch (err) {
        throw err;
    }
};

const pastDateError = (label) => common.returnResult(false, 400, `The expiry date of ${label} cannot be in the past.`);

/**
 * Turns the request's access lists into what is stored, refusing anything
 * this vendor cannot give. `current` is the user's stored access (EMPTY_ACCESS
 * on create): entries for modules no longer available to the vendor are kept
 * exactly as stored, and anything unchanged is not re-checked.
 * @returns {{ access, changedRoles, changedExtraModules } | { error }}
 */
const resolveAccess = (requested, current, context, today) => {
    try {
        const { moduleIndex, rolesById } = context;

        // Roles
        const currentRoles = new Map((current.roles || []).map((entry) => [String(entry.roleId), entry]));
        const roles = [];
        const changedRoles = [];
        for (const { roleId, expiryDate } of requested.roles) {
            const role = rolesById.get(String(roleId));
            if (!role) return { error: common.returnResult(false, 400, 'One of the selected roles no longer exists. Reload and try again.') };
            const expiry = expiryDate ? endOfDay(expiryDate, VENDOR_TIMEZONE) : null;
            const previous = currentRoles.get(String(roleId));
            const changed = !previous || !sameDate(previous.expiryDate, expiry);
            if (!previous && role.status !== 'A') {
                return { error: common.returnResult(false, 400, `The role "${role.roleName}" is inactive and cannot be given.`) };
            }
            if (changed && expiryDate && expiryDate < today) return { error: pastDateError(`the role "${role.roleName}"`) };
            const entry = { roleId: role._id, expiryDate: expiry };
            roles.push(entry);
            if (changed) changedRoles.push(entry);
        }

        // Extra modules - unavailable ones kept as stored.
        const currentExtras = new Map((current.extraModules || []).map((entry) => [String(entry.moduleId), entry]));
        const keptExtras = (current.extraModules || []).filter((entry) => !moduleIndex.assignableIds.has(String(entry.moduleId)));
        const keptCodes = new Set(keptExtras.map((entry) => moduleIndex.modulesById.get(String(entry.moduleId))?.code).filter(Boolean));
        const extraModules = [...keptExtras];
        const changedExtraModules = [];
        for (const { moduleCode, permissions, expiryDate } of requested.extraModules) {
            if (keptCodes.has(moduleCode)) continue;
            const module = moduleIndex.assignableByCode.get(moduleCode);
            if (!module) {
                return { error: common.returnResult(false, 400, `The module "${moduleCode}" is not available for your account and cannot be given.`) };
            }
            const offered = new Set(module.availablePermissions);
            const normalized = userAccessService.normalizePermissions(permissions);
            const invalid = normalized.filter((permission) => !offered.has(permission));
            if (invalid.length > 0) {
                return { error: common.returnResult(false, 400, `"${module.moduleName}" does not support: ${invalid.join(', ')}.`) };
            }
            const expiry = expiryDate ? endOfDay(expiryDate, VENDOR_TIMEZONE) : null;
            const previous = currentExtras.get(String(module._id));
            const changed = !previous || !sameDate(previous.expiryDate, expiry) || !samePermissions(previous.permissions, normalized);
            if (changed && expiryDate && expiryDate < today) return { error: pastDateError(`"${module.moduleName}"`) };
            const entry = { moduleId: module._id, permissions: normalized, expiryDate: expiry };
            extraModules.push(entry);
            if (changed) changedExtraModules.push(entry);
        }

        // Removed permissions - only what the user's roles actually give
        // (any of their roles, active or not, expired or not); removing View
        // removes the whole module. Unavailable modules kept as stored.
        const fromRoles = new Map();
        roles.forEach((entry) => {
            userAccessService.rolePermissionsByModule(rolesById.get(String(entry.roleId)), moduleIndex).forEach((permissions, moduleId) => {
                if (!fromRoles.has(moduleId)) fromRoles.set(moduleId, new Set());
                permissions.forEach((permission) => fromRoles.get(moduleId).add(permission));
            });
        });
        const revokedPermissions = (current.revokedPermissions || []).filter((entry) => !moduleIndex.assignableIds.has(String(entry.moduleId)));
        for (const { moduleCode, permissions } of requested.revokedPermissions) {
            const module = moduleIndex.assignableByCode.get(moduleCode);
            const granted = module ? fromRoles.get(String(module._id)) : null;
            if (!granted) continue;
            const removed = permissions.includes('view') ? [...granted] : permissions.filter((permission) => granted.has(permission));
            if (removed.length > 0) {
                revokedPermissions.push({ moduleId: module._id, permissions: userAccessService.normalizePermissions(removed).filter((p) => removed.includes(p)) });
            }
        }

        return { access: { roles, extraModules, revokedPermissions }, changedRoles, changedExtraModules };
    } catch (err) {
        throw err;
    }
};

/**
 * A staff editor may only give what they hold: everything the change adds to
 * the user's access, and everything a new / changed role or extra module
 * gives (e.g. an expiry pushed further out), must be within the editor's own
 * permissions. The owner (null) may give anything.
 * @returns returnResult on refusal, or null
 */
const checkGrants = (resolved, current, context, editorPermissions, now) => {
    try {
        if (editorPermissions === null) return null;
        const { moduleIndex, rolesById } = context;
        const compute = (access) => userAccessService.computeEffectivePermissions(access, rolesById, moduleIndex, now);

        const before = compute(current);
        const after = compute(resolved.access);
        const granted = new Map();
        after.forEach((permissions, code) => {
            const had = before.get(code) || [];
            const added = permissions.filter((permission) => !had.includes(permission));
            if (added.length > 0) granted.set(code, added);
        });
        const fromChanged = compute({
            roles: resolved.changedRoles,
            revokedPermissions: resolved.access.revokedPermissions,
            extraModules: resolved.changedExtraModules
        });
        fromChanged.forEach((permissions, code) => {
            granted.set(code, [...new Set([...(granted.get(code) || []), ...permissions])]);
        });

        const refused = [...granted.entries()]
            .filter(([code, permissions]) => !userAccessService.isWithin(new Map([[code, permissions]]), editorPermissions))
            .map(([code]) => moduleIndex.assignableByCode.get(code)?.moduleName || code);
        if (refused.length === 0) return null;
        return common.returnResult(false, 403, `You can only give permissions you have yourself. Not allowed in: ${refused.join(', ')}.`);
    } catch (err) {
        throw err;
    }
};

// The per-user extra module limit, checked when the extra modules changed.
const checkPerUserExtraLimit = (resolved, companyMasterData, now) => {
    try {
        if (resolved.changedExtraModules.length === 0) return null;
        const limit = resolveLimit(companyMasterData, 'numberOfSubModulesAllowedToAssignedAtOneTime', DEFAULT_SUB_MODULES_ALLOWED_AT_ONE_TIME);
        if (limit === null) return null;
        if (countLiveExtraModules(resolved.access.extraModules, now) > limit) {
            return common.returnResult(false, 403, `A user can have at most ${limit} extra module(s) at a time. Use a role, or contact support to raise the limit.`);
        }
        return null;
    } catch (err) {
        throw err;
    }
};

// 409 message when the email or phone number already belongs to another
// account of this vendor (any account - the owner and deleted users too,
// since both are unique per vendor).
const findDuplicate = async (vendorId, email, phone, excludeUserId = null) => {
    try {
        // Deleted accounts don't count: their email / phone can be used again.
        const filter = { vendorId, status: { $in: LIVE_USER_STATUSES }, $or: [{ email }, { phone_no: phone }] };
        if (excludeUserId) filter._id = { $ne: excludeUserId };
        const existing = await User.findOne(filter, { email: 1, phone_no: 1 }).lean();
        if (!existing) return null;
        const field = existing.email === email ? 'email address' : 'phone number';
        return common.returnResult(false, 409, `Another account already uses this ${field}.`);
    } catch (err) {
        throw err;
    }
};

const duplicateKeyResult = (error) => {
    try {
        const field = Object.keys(error?.keyValue || {}).includes('phone_no') ? 'phone number' : 'email address';
        return common.returnResult(false, 409, `Another account already uses this ${field}.`);
    } catch (err) {
        throw err;
    }
};

// One live staff user of this vendor, or null.
const findLiveStaff = async (vendorId, id, projection = PROJECTION) => {
    try {
        if (!common.validateObjectId(id).valid) return null;
        return await User.findOne({ _id: id, vendorId, role: STAFF, status: { $in: LIVE_STATUSES } }, projection).lean();
    } catch (err) {
        throw err;
    }
};

// A staff editor may only manage users whose access is within their own.
const checkManageable = (user, context, editorPermissions, now) => {
    try {
        if (editorPermissions === null) return null;
        const effective = userAccessService.computeEffectivePermissions(user, context.rolesById, context.moduleIndex, now);
        if (userAccessService.isWithin(effective, editorPermissions)) return null;
        return common.returnResult(false, 403, 'You cannot change a user who has access you do not have yourself.');
    } catch (err) {
        throw err;
    }
};

const selfError = () => common.returnResult(false, 403, 'You cannot change your own account here.');

/**
 * What the user form needs: the vendor's roles (with what each gives), the
 * modules access can be given in, what the signed-in user may give
 * (grantable, null = everything), the limits and today's date.
 */
const fetchFormOptions = async (vendorId, companyMasterData, websiteMasterData, editorPermissions) => {
    try {
        const [context, usageResult] = await Promise.all([
            loadContext(vendorId, companyMasterData, websiteMasterData),
            fetchUsage(vendorId, companyMasterData)
        ]);
        if (context.error) return context.error;
        const { moduleIndex, rolesById } = context;

        const roles = [...rolesById.values()]
            .map((role) => ({
                roleId: role._id,
                roleName: role.roleName,
                status: role.status,
                modules: [...userAccessService.rolePermissionsByModule(role, moduleIndex).entries()]
                    .map(([moduleId, permissions]) => ({
                        moduleCode: moduleIndex.modulesById.get(moduleId).code,
                        permissions: userAccessService.normalizePermissions([...permissions])
                    }))
            }))
            .sort((a, b) => a.roleName.localeCompare(b.roleName));

        const modules = [...moduleIndex.assignableByCode.values()]
            .sort((a, b) => a.precedence - b.precedence)
            .map((module) => ({
                moduleCode: module.code,
                moduleName: module.moduleName,
                availablePermissions: userAccessService.normalizePermissions(module.availablePermissions)
            }));

        // Every live designation (inactive ones too - users may hold them).
        const designations = [...context.designationsById.values()].map((designation) => ({
            designationId: designation._id,
            name: designation.name,
            code: designation.code,
            status: designation.status
        }));

        return common.returnResult(true, 200, 'User form options fetched successfully', {
            roles,
            modules,
            designationsEnabled: context.designationsEnabled,
            designations,
            grantable: editorPermissions === null ? null : Object.fromEntries(editorPermissions),
            usage: usageResult.meta.usage,
            today: todayString(VENDOR_TIMEZONE),
            canChangePassword: canChangePassword(companyMasterData, websiteMasterData)
        });
    } catch (err) {
        throw err;
    }
};

/**
 * @param {Object} query - validated listUsersQuerySchema (roleId already decoded, or null)
 */
const fetchUsers = async (vendorId, companyMasterData, websiteMasterData, query, editorId, editorPermissions) => {
    try {
        const { page, limit, search, status, sortBy, roleId, designationId, fromDate, toDate } = query;
        const filter = {
            vendorId,
            role: STAFF,
            status: status === 'all' ? { $in: LIVE_STATUSES } : status
        };
        if (search) {
            const pattern = new RegExp(escapeRegex(search), 'i');
            filter.$or = [{ name: pattern }, { email: pattern }, { phone_no: pattern }];
        }
        if (roleId) filter['roles.roleId'] = roleId;
        if (fromDate || toDate) {
            filter.createdAt = {};
            if (fromDate) filter.createdAt.$gte = fromDate;
            if (toDate) filter.createdAt.$lte = toDate;
        }

        // Loaded first: the designation filter applies only while
        // Designation Master is available.
        const context = await loadContext(vendorId, companyMasterData, websiteMasterData);
        if (context.error) return context.error;
        if (designationId && context.designationsEnabled) filter.designationIds = designationId;

        let listQuery = User.find(filter, PROJECTION).sort(SORTS[sortBy] || SORTS.newest).skip((page - 1) * limit).limit(limit);
        if (sortBy === 'nameAsc' || sortBy === 'nameDesc') listQuery = listQuery.collation(NAME_COLLATION);

        const [users, total, usageResult] = await Promise.all([
            listQuery.lean(),
            User.countDocuments(filter),
            fetchUsage(vendorId, companyMasterData)
        ]);

        const now = new Date();
        return common.returnResult(true, 200, 'Users fetched successfully', {
            users: users.map((user) => describeUser(user, context, now, editorPermissions, editorId)),
            pagination: { total, page, limit, totalPages: Math.max(Math.ceil(total / limit), 1) },
            usage: usageResult.meta.usage
        });
    } catch (err) {
        throw err;
    }
};

const fetchUserById = async (vendorId, companyMasterData, websiteMasterData, id, editorId, editorPermissions) => {
    try {
        const [user, context] = await Promise.all([
            findLiveStaff(vendorId, id),
            loadContext(vendorId, companyMasterData, websiteMasterData)
        ]);
        if (!user) return common.returnResult(false, 404, 'User not found.');
        if (context.error) return context.error;
        return common.returnResult(true, 200, 'User fetched successfully', {
            user: describeUser(user, context, new Date(), editorPermissions, editorId)
        });
    } catch (err) {
        throw err;
    }
};

/**
 * New active staff user. Limits and duplicate checks run under the users
 * lock, so simultaneous creates cannot pass them.
 * @param {Object} body - validated createUserSchema, role ids decoded
 */
const createUser = async (vendorId, companyMasterData, websiteMasterData, body, editorId, editorPermissions) => {
    try {
        const now = new Date();
        const context = await loadContext(vendorId, companyMasterData, websiteMasterData);
        if (context.error) return context.error;

        const resolved = resolveAccess(body, EMPTY_ACCESS, context, todayString(VENDOR_TIMEZONE));
        if (resolved.error) return resolved.error;
        const designations = resolveDesignations(body.designationIds, [], context);
        if (designations.error) return designations.error;
        const refused = checkGrants(resolved, EMPTY_ACCESS, context, editorPermissions, now)
            || checkPerUserExtraLimit(resolved, companyMasterData, now);
        if (refused) return refused;

        const usersLimit = resolveLimit(companyMasterData, 'numberOfUsersAllowed', DEFAULT_USERS_ALLOWED);
        const extrasLimit = resolveLimit(companyMasterData, 'numberOfSubModulesAllowedToAssigned', DEFAULT_SUB_MODULES_ALLOWED_TO_ASSIGN);
        const needsExtrasSlot = countLiveExtraModules(resolved.access.extraModules, now) > 0;
        // Hashed before taking the lock - it is the slow part.
        const hashedPassword = await bcrypt.hash(body.password, getSaltRounds());

        return await precedenceService.withScopeLocks(vendorId, [userLock(vendorId)], async () => {
            try {
                const duplicate = await findDuplicate(vendorId, body.email, body.phone_no);
                if (duplicate) return duplicate;

                const [staff, withExtras] = await Promise.all([
                    countStaff(vendorId),
                    needsExtrasSlot ? countUsersWithExtraModules(vendorId, now) : 0
                ]);
                if (usersLimit !== null && staff >= usersLimit) {
                    return common.returnResult(false, 403, `You can create at most ${usersLimit} user(s). Delete one or contact support to raise the limit.`);
                }
                if (needsExtrasSlot && extrasLimit !== null && withExtras >= extrasLimit) {
                    return common.returnResult(false, 403, `Only ${extrasLimit} user(s) can have extra modules at a time. Use a role instead, or contact support to raise the limit.`);
                }

                const outcome = await settle(User.create({
                    vendorId,
                    name: body.name,
                    email: body.email,
                    phone_no: body.phone_no,
                    password: hashedPassword,
                    authProvider: 'local',
                    role: STAFF,
                    ...resolved.access,
                    designationIds: designations.designationIds,
                    status: 'A',
                    createdBy: editorId || null,
                    activeMarkedBy: editorId || null,
                    activeMarkedDate: now
                }));
                if (outcome.error) {
                    if (outcome.error.code === 11000) return duplicateKeyResult(outcome.error);
                    throw outcome.error;
                }

                const created = outcome.value.toObject();
                return common.returnResult(true, 201, 'User created successfully', {
                    user: describeUser(created, context, now, editorPermissions, editorId)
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
 * Replaces the user's details and access. A new password (only while the
 * vendor's "admin may change passwords" feature is on) signs the user out
 * everywhere.
 * @param {Object} body - validated updateUserSchema, role ids decoded
 */
const updateUser = async (vendorId, companyMasterData, websiteMasterData, id, body, editorId, editorPermissions) => {
    try {
        if (!common.validateObjectId(id).valid) return common.returnResult(false, 400, 'Invalid user id.');
        if (String(id) === String(editorId)) return selfError();
        if (body.password && !canChangePassword(companyMasterData, websiteMasterData)) {
            return common.returnResult(false, 403, 'Changing a user\'s password is not enabled for your account.');
        }

        const now = new Date();
        const [current, context] = await Promise.all([
            findLiveStaff(vendorId, id, ACCESS_PROJECTION),
            loadContext(vendorId, companyMasterData, websiteMasterData)
        ]);
        if (!current) return common.returnResult(false, 404, 'User not found.');
        if (context.error) return context.error;

        const notManageable = checkManageable(current, context, editorPermissions, now);
        if (notManageable) return notManageable;

        const resolved = resolveAccess(body, current, context, todayString(VENDOR_TIMEZONE));
        if (resolved.error) return resolved.error;
        const designations = resolveDesignations(body.designationIds, current.designationIds, context);
        if (designations.error) return designations.error;
        const refused = checkGrants(resolved, current, context, editorPermissions, now)
            || checkPerUserExtraLimit(resolved, companyMasterData, now);
        if (refused) return refused;

        const extrasLimit = resolveLimit(companyMasterData, 'numberOfSubModulesAllowedToAssigned', DEFAULT_SUB_MODULES_ALLOWED_TO_ASSIGN);
        const needsExtrasSlot = countLiveExtraModules(resolved.access.extraModules, now) > 0
            && countLiveExtraModules(current.extraModules, now) === 0;
        const hashedPassword = body.password ? await bcrypt.hash(body.password, getSaltRounds()) : null;

        const result = await precedenceService.withScopeLocks(vendorId, [userLock(vendorId)], async () => {
            try {
                const duplicate = await findDuplicate(vendorId, body.email, body.phone_no, id);
                if (duplicate) return duplicate;

                if (needsExtrasSlot && extrasLimit !== null && await countUsersWithExtraModules(vendorId, now, id) >= extrasLimit) {
                    return common.returnResult(false, 403, `Only ${extrasLimit} user(s) can have extra modules at a time. Use a role instead, or contact support to raise the limit.`);
                }

                const changes = {
                    name: body.name,
                    email: body.email,
                    phone_no: body.phone_no,
                    ...resolved.access,
                    designationIds: designations.designationIds,
                    updatedBy: editorId || null
                };
                if (hashedPassword) changes.password = hashedPassword;

                const outcome = await settle(User.findOneAndUpdate(
                    { _id: id, vendorId, role: STAFF, status: { $in: LIVE_STATUSES } },
                    { $set: changes },
                    { returnDocument: 'after', runValidators: true, projection: PROJECTION, lean: true }
                ));
                if (outcome.error) {
                    if (outcome.error.code === 11000) return duplicateKeyResult(outcome.error);
                    throw outcome.error;
                }
                if (!outcome.value) return common.returnResult(false, 404, 'User not found.');
                return common.returnResult(true, 200, 'User updated successfully', {
                    user: describeUser(outcome.value, context, now, editorPermissions, editorId)
                });
            } catch (err) {
                throw err;
            }
        });

        // A new password ends every session of the user.
        if (result.isSuccess && hashedPassword) await RefreshToken.deleteMany({ userId: id });
        return result;
    } catch (err) {
        throw err;
    }
};

/**
 * The users (live staff of this vendor) an activate / deactivate / delete
 * acts on - never the signed-in user, and for a staff editor only users
 * within their own access.
 * @returns {{ users } | { error }}
 */
const loadTargets = async (vendorId, companyMasterData, websiteMasterData, ids, editorId, editorPermissions) => {
    try {
        const idCheck = common.validateObjectId(ids);
        if (!idCheck.valid) return { error: common.returnResult(false, 400, 'Invalid user id.') };
        if (ids.some((id) => String(id) === String(editorId))) return { error: selfError() };

        const users = await User.find(
            { _id: { $in: ids }, vendorId, role: STAFF, status: { $in: LIVE_STATUSES } },
            ACCESS_PROJECTION
        ).lean();
        if (users.length !== ids.length) {
            return { error: common.returnResult(false, 404, ids.length === 1 ? 'User not found.' : 'One or more users were not found.') };
        }

        if (editorPermissions !== null) {
            const context = await loadContext(vendorId, companyMasterData, websiteMasterData);
            if (context.error) return { error: context.error };
            const now = new Date();
            for (const user of users) {
                const notManageable = checkManageable(user, context, editorPermissions, now);
                if (notManageable) return { error: notManageable };
            }
        }
        return { users };
    } catch (err) {
        throw err;
    }
};

/**
 * Activates / deactivates users (one or many). Users already in that status
 * are counted as done but not rewritten.
 * @param {'A'|'I'} status
 * @returns returnResult - meta { updatedCount, changedCount }
 */
const changeUsersStatus = async (vendorId, companyMasterData, websiteMasterData, ids, status, editorId, editorPermissions) => {
    try {
        const targets = await loadTargets(vendorId, companyMasterData, websiteMasterData, ids, editorId, editorPermissions);
        if (targets.error) return targets.error;

        const now = new Date();
        const statusFields = status === 'A'
            ? { status: 'A', activeMarkedBy: editorId || null, activeMarkedDate: now }
            : { status: 'I', inActiveMarkedBy: editorId || null, inActiveMarkedDate: now };
        const result = await User.updateMany(
            { _id: { $in: ids }, vendorId, role: STAFF, status: { $nin: ['D', status] } },
            { $set: { ...statusFields, updatedBy: editorId || null } }
        );

        const label = status === 'A' ? 'active' : 'inactive';
        const message = ids.length === 1 ? `User marked ${label}` : `${ids.length} user(s) marked ${label}`;
        return common.returnResult(true, 200, message, { updatedCount: ids.length, changedCount: result.modifiedCount });
    } catch (err) {
        throw err;
    }
};

/**
 * Soft-deletes users (one or many) and ends their sessions. Their email and
 * phone number stay taken (unique per vendor, deleted accounts included).
 * @returns returnResult - meta { deletedCount }
 */
const deleteUsers = async (vendorId, companyMasterData, websiteMasterData, ids, editorId, editorPermissions) => {
    try {
        const targets = await loadTargets(vendorId, companyMasterData, websiteMasterData, ids, editorId, editorPermissions);
        if (targets.error) return targets.error;

        const result = await User.updateMany(
            { _id: { $in: ids }, vendorId, role: STAFF, status: { $in: LIVE_STATUSES } },
            { $set: { status: 'D', deletedBy: editorId || null, deletedAt: new Date() } }
        );
        await RefreshToken.deleteMany({ userId: { $in: ids } });

        const message = ids.length === 1 ? 'User deleted successfully' : `${result.modifiedCount} user(s) deleted`;
        return common.returnResult(true, 200, message, { deletedCount: result.modifiedCount });
    } catch (err) {
        throw err;
    }
};

export default {
    isWriteEnabled,
    fetchUsage,
    fetchFormOptions,
    fetchUsers,
    fetchUserById,
    createUser,
    updateUser,
    changeUsersStatus,
    deleteUsers
};
