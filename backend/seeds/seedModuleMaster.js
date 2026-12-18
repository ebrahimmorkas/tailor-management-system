import ModuleMaster from '../src/models/ModuleMaster.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from './seedUtils.js';

// The admin panel sections. isSystemModule: true = core, assigned to every
// vendor and never gated behind a feature flag. A non-system module's flag
// is listed in MODULE_FEATURE_FLAG (services/moduleMasterService.js).
// availablePermissions = the operations a Role Master role can allow in the
// module (models/ModuleMaster.js MODULE_PERMISSIONS); empty = cannot be put
// in a role.
// Add new modules here as features are built.
//
// Safe to re-run: matched by code and updated in place.
const modules = [
    { moduleName: 'Dashboard', shortModuleName: 'Dashboard', code: 'DASHBOARD', precedence: 1, isSystemModule: true, description: 'Admin dashboard overview.', availablePermissions: [] },
    { moduleName: 'Customers', shortModuleName: 'Customers', code: 'CUSTOMERS', precedence: 2, isSystemModule: false, searchKeywords: ['customer', 'customers', 'client', 'bill', 'phone', 'its'], description: 'Customer management.', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus'] },
    { moduleName: 'Customer Measurements', shortModuleName: 'Customer Measurements', code: 'CUSTOMER_MEASUREMENTS', precedence: 2.05, isSystemModule: false, searchKeywords: ['measurement', 'measurements', 'customer', 'size', 'profile', 'saved', 'prefetch'], description: "Each customer's saved measurements per cloth and sub type: filled into new orders and kept up to date from them.", availablePermissions: ['view', 'create', 'edit', 'delete'] },
    { moduleName: 'Measurement Master', shortModuleName: 'Measurements', code: 'MEASUREMENT_MASTER', precedence: 3, isSystemModule: false, searchKeywords: ['measurement', 'measurements', 'size', 'body', 'code'], description: 'The measurements the vendor takes (Chest, Waist, ...): name, code, description, images.', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder'] },
    { moduleName: 'Types of Clothes', shortModuleName: 'Types of Clothes', code: 'TYPES_OF_CLOTHES', precedence: 3.1, isSystemModule: false, searchKeywords: ['cloth', 'clothes', 'type', 'types', 'sub type', 'garment', 'kurta'], description: 'The types of clothes the vendor stitches (Kurta, Izar, ...) and their sub types.', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder'] },
    { moduleName: 'Embroidery Master', shortModuleName: 'Embroidery', code: 'EMBROIDERY_MASTER', precedence: 3.2, isSystemModule: false, searchKeywords: ['embroidery', 'design', 'work', 'code'], description: 'The embroidery designs the vendor offers (name, code, description).', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder'] },
    { moduleName: 'Makkhi Master', shortModuleName: 'Makkhi', code: 'MAKKHI_MASTER', precedence: 3.3, isSystemModule: false, searchKeywords: ['makkhi', 'design', 'code'], description: 'The makkhi designs the vendor offers (name, code, description).', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder'] },
    { moduleName: 'Fabric Master', shortModuleName: 'Fabric', code: 'FABRIC_MASTER', precedence: 3.35, isSystemModule: false, searchKeywords: ['fabric', 'fabrics', 'cloth', 'material', 'roll', 'rolls', 'stock', 'meter', 'code'], description: 'The fabrics the vendor keeps: name, code, price per meter, images and stock by roll size.', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder'] },
    { moduleName: 'Fabric Stock', shortModuleName: 'Fabric Stock', code: 'FABRIC_STOCK', precedence: 3.36, isSystemModule: false, searchKeywords: ['fabric', 'stock', 'roll', 'rolls', 'meter', 'inventory', 'increase', 'decrease', 'adjust', 'history', 'low stock'], description: 'Fabric stock roll by roll: increase, decrease, adjust and the full history (needs Fabric Master).', availablePermissions: ['view', 'increaseStock', 'decreaseStock', 'adjustStock'] },
    { moduleName: 'Flow Master', shortModuleName: 'Flow', code: 'FLOW_MASTER', precedence: 3.4, isSystemModule: false, searchKeywords: ['flow', 'flows', 'process', 'step', 'steps', 'stage', 'workflow', 'order flow', 'default flow', 'code'], description: 'Named order flows: the steps an order follows between shops (Cutting -> Embroidery -> ...).', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder'] },
    { moduleName: 'Work Master', shortModuleName: 'Work', code: 'WORK_MASTER', precedence: 3.45, isSystemModule: false, searchKeywords: ['work', 'works', 'job', 'process', 'in house', 'out house', 'outside', 'karigar'], description: 'The works done on a garment (Cutting, Stitching, Ironing, ...), each In House or Out House.', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus', 'reorder'] },
    { moduleName: 'Orders', shortModuleName: 'Orders', code: 'ORDERS', precedence: 4, isSystemModule: false, searchKeywords: ['order', 'orders', 'new order', 'create order', 'stitch', 'stitching', 'measurement', 'bill'], description: 'Tailoring orders: clothes, sub types, measurements, quantity and price per cloth.', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus'] },
    { moduleName: 'Work Assignment', shortModuleName: 'Work Assignment', code: 'WORK_ASSIGNMENT', precedence: 4.1, isSystemModule: false, searchKeywords: ['work', 'assign', 'assignment', 'worker', 'karigar', 'in house', 'out house', 'given', 'returned', 'deliver', 'delivery', 'dashboard', 'progress'], description: "Give an order's pieces to workers work by work (following each cloth's flow), track what is given out and returned, and deliver to the customer. Also powers the Dashboard.", availablePermissions: ['view', 'create', 'edit', 'delete'] },
    { moduleName: 'Audit Trail', shortModuleName: 'Audit Trail', code: 'AUDIT_TRAIL', precedence: 9, isSystemModule: false, searchKeywords: ['audit', 'logs', 'activity', 'history', 'who changed'], description: 'Who changed what (old and new values), logins and logouts. Only the owner sees it.', availablePermissions: ['view'] },
    { moduleName: 'My Work', shortModuleName: 'My Work', code: 'MY_WORK', precedence: 4.2, isSystemModule: true, searchKeywords: ['my work', 'my jobs', 'tasks', 'worker'], description: 'Every user sees the in-house work given to them and marks it started / done.', availablePermissions: [] },
    { moduleName: 'Role Master', shortModuleName: 'Role Master', code: 'ROLE_MASTER', precedence: 5, isSystemModule: false, searchKeywords: ['role', 'roles', 'permission', 'permissions', 'access', 'staff'], description: 'Roles for staff users: which modules and operations each role may use.', availablePermissions: ['view', 'create', 'edit', 'delete'] },
    { moduleName: 'Users', shortModuleName: 'Users', code: 'USERS', precedence: 5.1, isSystemModule: false, searchKeywords: ['user', 'users', 'staff', 'employee', 'access', 'login'], description: 'Staff users who sign in to the admin panel, with their roles and permissions.', availablePermissions: ['view', 'create', 'edit', 'delete', 'changeStatus'] },
    { moduleName: 'Company Settings', shortModuleName: 'Company Settings', code: 'COMPANY_SETTINGS', precedence: 99, isSystemModule: true, description: "Vendor's own store configuration.", availablePermissions: ['view', 'edit'] }
];

// Modules that no longer exist - removed for good on every run (their
// unique names/codes are freed) along with every vendor's assignment of them.
const REMOVED_MODULE_CODES = ['MEASUREMENTS'];

const removeObsoleteModules = async () => {
    const removed = await ModuleMaster.find({ code: { $in: REMOVED_MODULE_CODES } }, { _id: 1 }).lean();
    if (removed.length === 0) return [];
    const removedIds = removed.map((m) => m._id);
    const affectedVendors = await CompanyMaster.find({ 'assignedModules.moduleId': { $in: removedIds } }, { vendorId: 1 }).lean();
    await CompanyMaster.updateMany(
        { 'assignedModules.moduleId': { $in: removedIds } },
        { $pull: { assignedModules: { moduleId: { $in: removedIds } } } }
    );
    await ModuleMaster.deleteMany({ _id: { $in: removedIds } });
    return affectedVendors.map((c) => redisKeys.companyMaster(c.vendorId));
};

runSeed('seedModuleMaster', async () => {
    const companyMasterKeysToClear = await removeObsoleteModules();
    for (const moduleData of modules) {
        await ModuleMaster.findOneAndUpdate(
            { code: moduleData.code },
            { ...moduleData, status: 'A' },
            { upsert: true, setDefaultsOnInsert: true }
        );
    }
    return {
        message: `${modules.length} modules upserted`,
        redisKeysToClear: [redisKeys.moduleMaster(), ...companyMasterKeysToClear]
    };
});
