import ModuleMaster from '../src/models/ModuleMaster.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import WebsiteMaster from '../src/models/WebsiteMaster.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration: removes the ADD_CUSTOMER ("Add Customer") module. It was
// never built - customers are added from the Customers module - so:
//   1. it is taken out of every vendor's assigned modules, every role and
//      every user's extra / removed permissions;
//   2. the ModuleMaster record is deleted;
//   3. its flag isAdminAddingCustomersFeatureAllowed is removed from
//      WebsiteMaster and every CompanyMaster.
//
//   npm run migrate:remove-add-customer      (also part of npm run seed:dev)
//
// Safe to re-run: with the module gone, it only clears the flag (if any).
const MODULE_CODE = 'ADD_CUSTOMER';
const FLAG = 'isAdminAddingCustomersFeatureAllowed';

const removeModuleReferences = async (moduleId) => {
    try {
        const pull = (field) => ({ $pull: { [field]: { moduleId } } });
        const [vendors, roles, extras, revoked] = await Promise.all([
            CompanyMaster.collection.updateMany({ 'assignedModules.moduleId': moduleId }, pull('assignedModules')),
            Role.collection.updateMany({ 'modules.moduleId': moduleId }, pull('modules')),
            User.collection.updateMany({ 'extraModules.moduleId': moduleId }, pull('extraModules')),
            User.collection.updateMany({ 'revokedPermissions.moduleId': moduleId }, pull('revokedPermissions'))
        ]);
        await ModuleMaster.collection.deleteOne({ _id: moduleId });
        return `module removed (from ${vendors.modifiedCount} vendor(s), ${roles.modifiedCount} role(s), `
            + `${extras.modifiedCount + revoked.modifiedCount} user entr(ies))`;
    } catch (err) {
        throw err;
    }
};

runSeed('removeAddCustomerModule', async () => {
    try {
        const module = await ModuleMaster.findOne({ code: MODULE_CODE }, { _id: 1 }).lean();
        const lines = [module ? await removeModuleReferences(module._id) : 'module: already gone'];

        // The flag is no longer in the schemas, so the raw collections are used.
        for (const Model of [WebsiteMaster, CompanyMaster]) {
            const result = await Model.collection.updateMany({ [FLAG]: { $exists: true } }, { $unset: { [FLAG]: '' } });
            lines.push(`${Model.modelName}: flag removed from ${result.modifiedCount} record(s)`);
        }

        const vendorIds = await CompanyMaster.distinct('vendorId');
        return {
            message: lines.join('; '),
            redisKeysToClear: [
                redisKeys.moduleMaster(),
                redisKeys.websiteMaster(),
                ...vendorIds.map((vendorId) => redisKeys.companyMaster(String(vendorId)))
            ]
        };
    } catch (err) {
        throw err;
    }
});
