import ModuleMaster from '../models/ModuleMaster.js';
import redisService from './redisService.js';
import redisKeys from '../utils/redisKeys.js';
import common from '../utils/common.js';

// All active modules, cached as one list (ModuleMaster is a small, global,
// platform-managed catalogue - same "single cached snapshot" convention as
// websiteMasterService.fetchWebsiteMasterData).
const fetchAllActiveModules = async () => {
    try {
        const modules = await redisService.getOrSet(
            redisKeys.moduleMaster(),
            async () => await ModuleMaster.find({ status: 'A' }).lean(),
            3600
        );
        return common.returnResult(true, 200, 'Modules fetched successfully', { modules: modules || [] });
    } catch (err) {
        throw err;
    }
};

// Admin catalogue listing - straight from DB (not the cached snapshot), since
// this is an infrequent admin-only read and should include inactive modules.
const fetchAllModulesAdmin = async () => {
    try {
        const modules = await ModuleMaster.find(
            { status: { $in: ['A', 'I'] } },
            null,
            { sort: { precedence: 1, moduleName: 1 } }
        ).lean();
        return common.returnResult(true, 200, 'Modules fetched successfully', { modules });
    } catch (err) {
        throw err;
    }
};

const fetchModuleByCode = async (code) => {
    try {
        const allModulesResult = await fetchAllActiveModules();
        if (!allModulesResult.isSuccess) {
            return allModulesResult;
        }

        const module = allModulesResult.meta.modules.find((m) => m.code === code);
        if (!module) {
            return common.returnResult(false, 404, `Module with code "${code}" not found.`);
        }

        return common.returnResult(true, 200, 'Module fetched successfully', { module });
    } catch (err) {
        throw err;
    }
};

// Single source of truth for "is this CompanyMaster.assignedModules entry
// usable right now" - shared by checkModuleAssigned (per-route gate) and
// fetchAssignedModulesForVendor (sidebar listing) so the two never drift apart.
const isAssignmentActive = (assignment, now = new Date()) => {
    try {
        if (!assignment || assignment.revokedAt) return false;
        if (assignment.startDate && now < new Date(assignment.startDate)) return false;
        if (assignment.expiryDate && now > new Date(assignment.expiryDate)) return false;
        return true;
    } catch (err) {
        throw err;
    }
};

// Maps a non-system module's code to the boolean flag (present on BOTH
// WebsiteMaster and CompanyMaster) that actually turns that feature on. A
// module with no entry here (the system modules) has no such flag, so it is
// never gated by these checks. A module mapped to a list needs every one of
// those flags on.
const MODULE_FEATURE_FLAG = {
    MEASUREMENT_MASTER: 'isMeasurementMasterFeatureOn',
    CUSTOMERS: 'isCustomersModuleFeatureOn',
    CUSTOMER_MEASUREMENTS: 'isCustomerMeasurementsFeatureOn',
    TYPES_OF_CLOTHES: 'isTypesOfClothesFeatureOn',
    ROLE_MASTER: 'isRoleMasterFeatureOn',
    EMBROIDERY_MASTER: 'isEmbroideryMasterFeatureOn',
    MAKKHI_MASTER: 'isMakkhiMasterFeatureOn',
    FABRIC_MASTER: 'isFabricMasterFeatureOn',
    // Fabric Stock has no flag of its own: it lives and dies with Fabric Master.
    FABRIC_STOCK: 'isFabricMasterFeatureOn',
    FLOW_MASTER: 'isFlowMasterFeatureOn',
    WORK_MASTER: 'isWorkMasterFeatureOn',
    ORDERS: 'isOrderFeatureOn',
    AUDIT_TRAIL: 'isAuditTrailFeatureOn'
};

// Flags that gate only WRITING in a module - reading it never depends on
// them (the module stays visible and readable when they are off). Users:
// staff users can always be listed, but created / changed only while Role
// Master is on (without roles, users make no sense).
const MODULE_WRITE_FLAG = {
    USERS: 'isRoleMasterFeatureOn'
};

// Modules that are HIDDEN (not read-only) while the vendor's own
// CompanyMaster flag is off. Fabric Stock: with Fabric Master off for the
// vendor, stock is not tracked at all (shown as unlimited), so there is
// nothing to open.
// Audit Trail: nothing is recorded while the vendor's flag is off.
const MODULE_HIDDEN_WHEN_VENDOR_FLAG_OFF = new Set(['FABRIC_STOCK', 'AUDIT_TRAIL']);

// Modules only the vendor's owner opens: never offered in roles, never
// listed for staff.
const OWNER_ONLY_MODULES = new Set(['AUDIT_TRAIL']);

// Modules that only make sense while other modules are open too: Fabric
// Stock needs Fabric Master (assigned, and switched on platform-wide); Work
// Assignment needs Orders and Work Master; My Work needs Work Assignment.
const MODULE_REQUIRES_MODULES = {
    FABRIC_STOCK: ['FABRIC_MASTER'],
    // Work is given on orders, from the works of Work Master.
    WORK_ASSIGNMENT: ['ORDERS', 'WORK_MASTER'],
    MY_WORK: ['WORK_ASSIGNMENT']
};

const getModuleFeatureFlags = (moduleCode) => {
    try {
        return [].concat(MODULE_FEATURE_FLAG[moduleCode] || []);
    } catch (err) {
        throw err;
    }
};

// Fully usable (read AND write): flag on in BOTH masters (feature flags and
// write-only flags alike).
const isModuleFeatureEnabled = (moduleCode, websiteMasterData, companyMasterData) => {
    try {
        return [...getModuleFeatureFlags(moduleCode), ...[].concat(MODULE_WRITE_FLAG[moduleCode] || [])]
            .every((flag) => !!(websiteMasterData?.[flag] && companyMasterData?.[flag]));
    } catch (err) {
        throw err;
    }
};

// Shown at all (at least readable): flag on in WebsiteMaster. The vendor's
// own CompanyMaster flag off only makes the module read-only - it stays in
// the sidebar (same rule as checkFeatureAccess(flag, 'read')).
const isModuleVisible = (moduleCode, websiteMasterData) => {
    try {
        return getModuleFeatureFlags(moduleCode).every((flag) => !!websiteMasterData?.[flag]);
    } catch (err) {
        throw err;
    }
};

// The modules this vendor can open right now: actively assigned AND (for
// non-system modules) switched on platform-wide, in precedence order. A
// module in MODULE_HIDDEN_WHEN_VENDOR_FLAG_OFF also needs the vendor's own
// flag on, and one in MODULE_REQUIRES_MODULES needs those modules open too.
// Raw module documents (internal use - ids are not encoded).
const fetchVisibleModulesForVendor = async (companyMasterData, websiteMasterData) => {
    try {
        const allModulesResult = await fetchAllActiveModules();
        if (!allModulesResult.isSuccess) {
            return allModulesResult;
        }

        const modulesById = new Map(allModulesResult.meta.modules.map((m) => [m._id.toString(), m]));
        const assignedModules = companyMasterData?.assignedModules || [];
        const now = new Date();

        const open = assignedModules
            .filter((assignment) => isAssignmentActive(assignment, now))
            .map((assignment) => modulesById.get(assignment.moduleId.toString()))
            .filter((module) => module && isModuleVisible(module.code, websiteMasterData))
            .filter((module) => !MODULE_HIDDEN_WHEN_VENDOR_FLAG_OFF.has(module.code)
                || isModuleFeatureEnabled(module.code, websiteMasterData, companyMasterData));
        const openCodes = new Set(open.map((module) => module.code));
        const modules = open
            .filter((module) => (MODULE_REQUIRES_MODULES[module.code] || []).every((code) => openCodes.has(code)))
            .sort((a, b) => a.precedence - b.precedence);

        return common.returnResult(true, 200, 'Visible modules fetched successfully', { modules });
    } catch (err) {
        throw err;
    }
};

/**
 * Everything needed to read or write module permissions (roles, users), from
 * the cached module catalogue + this vendor's masters (no extra database
 * reads):
 *   modulesById      - every active catalogue module, by id string
 *   assignableByCode - modules permissions can be given in right now:
 *                      actively assigned to the vendor, switched on
 *                      platform-wide and with at least one
 *                      availablePermission (not Dashboard)
 *   assignableIds    - Set of the assignable modules' id strings
 * @returns {{ modulesById, assignableByCode, assignableIds } | { error }}
 */
const fetchModuleIndex = async (companyMasterData, websiteMasterData) => {
    try {
        const [allResult, visibleResult] = await Promise.all([
            fetchAllActiveModules(),
            fetchVisibleModulesForVendor(companyMasterData, websiteMasterData)
        ]);
        if (!allResult.isSuccess) return { error: allResult };
        if (!visibleResult.isSuccess) return { error: visibleResult };

        const modulesById = new Map(allResult.meta.modules.map((module) => [String(module._id), module]));
        const assignable = visibleResult.meta.modules
            .filter((module) => (module.availablePermissions || []).length > 0 && !OWNER_ONLY_MODULES.has(module.code));
        return {
            modulesById,
            assignableByCode: new Map(assignable.map((module) => [module.code, module])),
            assignableIds: new Set(assignable.map((module) => String(module._id)))
        };
    } catch (err) {
        throw err;
    }
};

// What the admin frontend uses to decide which sidebar sections to show,
// and which actions to offer in each.
//   readOnly    - shown, but this vendor's own feature flag is off (no writes)
//   permissions - what the signed-in user may do in it: everything the
//                 module offers for the owner; for staff, their effective
//                 permissions (userAccessService) - a module they have none
//                 in is left out. Modules without availablePermissions
//                 (Dashboard) are shown to everyone.
// @param {Map<string, string[]>|null} staffPermissions - null for the owner
const fetchAssignedModulesForVendor = async (companyMasterData, websiteMasterData, staffPermissions = null) => {
    try {
        const result = await fetchVisibleModulesForVendor(companyMasterData, websiteMasterData);
        if (!result.isSuccess) {
            return result;
        }

        const modules = result.meta.modules
            .filter((module) => !staffPermissions || !OWNER_ONLY_MODULES.has(module.code))
            .map((module) => {
                const offered = module.availablePermissions || [];
                const permissions = staffPermissions && offered.length > 0
                    ? (staffPermissions.get(module.code) || [])
                    : offered;
                return {
                    code: module.code,
                    moduleName: module.moduleName,
                    precedence: module.precedence,
                    readOnly: !isModuleFeatureEnabled(module.code, websiteMasterData, companyMasterData),
                    permissions,
                    // Shown with no permissions at all (Dashboard).
                    isOpenToAll: offered.length === 0
                };
            })
            .filter((module) => module.isOpenToAll || module.permissions.length > 0)
            .map(({ isOpenToAll, ...module }) => module);

        return common.returnResult(true, 200, 'Assigned modules fetched successfully', { modules });
    } catch (err) {
        throw err;
    }
};

export default {
    fetchAllActiveModules,
    fetchAllModulesAdmin,
    fetchModuleByCode,
    isAssignmentActive,
    MODULE_FEATURE_FLAG,
    MODULE_WRITE_FLAG,
    MODULE_HIDDEN_WHEN_VENDOR_FLAG_OFF,
    OWNER_ONLY_MODULES,
    MODULE_REQUIRES_MODULES,
    getModuleFeatureFlags,
    isModuleFeatureEnabled,
    isModuleVisible,
    fetchVisibleModulesForVendor,
    fetchModuleIndex,
    fetchAssignedModulesForVendor
};
