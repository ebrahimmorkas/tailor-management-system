import ModuleMaster from '../src/models/ModuleMaster.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from './seedUtils.js';

// The admin panel sections. isSystemModule: true = core, assigned to every
// vendor and never gated behind a feature flag. A non-system module's flag
// is listed in MODULE_FEATURE_FLAG (services/moduleMasterService.js).
// Add new modules here as features are built.
//
// Safe to re-run: matched by code and updated in place.
const modules = [
    { moduleName: 'Dashboard', shortModuleName: 'Dashboard', code: 'DASHBOARD', precedence: 1, isSystemModule: true, description: 'Admin dashboard overview.' },
    { moduleName: 'Customers', shortModuleName: 'Customers', code: 'CUSTOMERS', precedence: 2, isSystemModule: true, description: 'Customer management.' },
    { moduleName: 'Add User', shortModuleName: 'Add User', code: 'ADD_USER', precedence: 2.1, isSystemModule: false, description: 'Admin-created customer accounts.' },
    { moduleName: 'Measurements', shortModuleName: 'Measurements', code: 'MEASUREMENTS', precedence: 3, isSystemModule: true, description: 'Customer body measurements.' },
    { moduleName: 'Orders', shortModuleName: 'Orders', code: 'ORDERS', precedence: 4, isSystemModule: true, description: 'Tailoring order management.' },
    { moduleName: 'Company Settings', shortModuleName: 'Company Settings', code: 'COMPANY_SETTINGS', precedence: 99, isSystemModule: true, description: "Vendor's own store configuration." }
];

runSeed('seedModuleMaster', async () => {
    for (const moduleData of modules) {
        await ModuleMaster.findOneAndUpdate(
            { code: moduleData.code },
            { ...moduleData, status: 'A' },
            { upsert: true, setDefaultsOnInsert: true }
        );
    }
    return {
        message: `${modules.length} modules upserted`,
        redisKeysToClear: [redisKeys.moduleMaster()]
    };
});
