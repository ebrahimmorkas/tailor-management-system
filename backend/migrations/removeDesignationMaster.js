import mongoose from 'mongoose';
import ModuleMaster from '../src/models/ModuleMaster.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import WebsiteMaster from '../src/models/WebsiteMaster.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration: removes the DESIGNATION_MASTER ("Designation Master")
// module for good. Staff users are now given Work Master works instead
// (User.workIds), so:
//   1. the module is taken out of every vendor's assigned modules, every role
//      and every user's extra / removed permissions, and its ModuleMaster
//      record is deleted;
//   2. its flags are removed from WebsiteMaster and every CompanyMaster;
//   3. every user's designationIds (and that field's index) is removed;
//   4. the designationmasters collection (every vendor's designations) is
//      dropped.
//
//   npm run migrate:remove-designation-master   (also part of npm run seed:dev)
//
// Run it BEFORE seed:modules on a database that still has the module.
// Safe to re-run: whatever is already gone is skipped.
const MODULE_CODE = 'DESIGNATION_MASTER';
const WEBSITE_FLAGS = ['isDesignationMasterFeatureOn'];
const COMPANY_FLAGS = ['isDesignationMasterFeatureOn', 'numberOfDesignationAllowed'];
const USER_FIELD = 'designationIds';
const COLLECTION = 'designationmasters';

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

const unsetFields = async (Model, fields) => {
    try {
        const filter = { $or: fields.map((field) => ({ [field]: { $exists: true } })) };
        const unset = Object.fromEntries(fields.map((field) => [field, '']));
        const result = await Model.collection.updateMany(filter, { $unset: unset });
        return `${Model.modelName}: ${fields.join(', ')} removed from ${result.modifiedCount} record(s)`;
    } catch (err) {
        throw err;
    }
};

// Drops every index on the users collection that uses designationIds.
const dropUserIndexes = async () => {
    try {
        const indexes = await User.collection.indexes();
        const stale = indexes.filter((index) => Object.keys(index.key).includes(USER_FIELD));
        for (const index of stale) await User.collection.dropIndex(index.name);
        return `User: ${stale.length} ${USER_FIELD} index(es) dropped`;
    } catch (err) {
        throw err;
    }
};

const dropDesignations = async () => {
    try {
        const exists = await mongoose.connection.db.listCollections({ name: COLLECTION }, { nameOnly: true }).hasNext();
        if (!exists) return `${COLLECTION}: already gone`;
        const count = await mongoose.connection.db.collection(COLLECTION).countDocuments();
        await mongoose.connection.db.dropCollection(COLLECTION);
        return `${COLLECTION}: dropped (${count} record(s))`;
    } catch (err) {
        throw err;
    }
};

runSeed('removeDesignationMaster', async () => {
    try {
        const module = await ModuleMaster.findOne({ code: MODULE_CODE }, { _id: 1 }).lean();
        const lines = [module ? await removeModuleReferences(module._id) : 'module: already gone'];

        // The fields are no longer in the schemas, so the raw collections are used.
        lines.push(await unsetFields(WebsiteMaster, WEBSITE_FLAGS));
        lines.push(await unsetFields(CompanyMaster, COMPANY_FLAGS));
        lines.push(await unsetFields(User, [USER_FIELD]));
        lines.push(await dropUserIndexes());
        lines.push(await dropDesignations());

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
