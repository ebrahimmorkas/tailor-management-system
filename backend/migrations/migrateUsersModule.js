import ModuleMaster from '../src/models/ModuleMaster.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import WebsiteMaster from '../src/models/WebsiteMaster.js';
import User from '../src/models/User.js';
import redisKeys from '../src/utils/redisKeys.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration for the Users module:
//   1. module ADD_USER -> ADD_CUSTOMER ("Add Customer") - renamed in place, so
//      every vendor's assignment of it stays;
//   2. isAdminAddingUserFeatureAllowed -> isAdminAddingCustomersFeatureAllowed
//      in WebsiteMaster and every CompanyMaster;
//   3. users: role 'user' -> 'staff'; the single roleId -> the roles list
//      (no expiry); username removed;
//   4. the users collection's indexes brought in line with models/User.js
//      (the old username / roleId indexes are dropped).
// CompanyMaster.numberOfUsersAllowed is left as it is: it now limits staff
// users - check each vendor's value (null = unlimited).
//
//   npm run migrate:users-module      (then npm run seed:modules for the new USERS module;
//                                      npm run seed:dev runs both, in that order)
//
// Safe to re-run: every step only touches what is still in the old shape.
const OLD_FLAG = 'isAdminAddingUserFeatureAllowed';
const NEW_FLAG = 'isAdminAddingCustomersFeatureAllowed';

const renameModule = async () => {
    try {
        const old = await ModuleMaster.findOne({ code: 'ADD_USER' }, { _id: 1 }).lean();
        if (!old) return 'module: nothing to rename';
        if (await ModuleMaster.exists({ code: 'ADD_CUSTOMER' })) {
            return 'module: ADD_CUSTOMER already exists - ADD_USER left alone, remove it by hand';
        }
        await ModuleMaster.updateOne(
            { _id: old._id },
            { $set: { code: 'ADD_CUSTOMER', moduleName: 'Add Customer', shortModuleName: 'Add Customer' } }
        );
        return 'module: ADD_USER renamed to ADD_CUSTOMER';
    } catch (err) {
        throw err;
    }
};

// The old flag is no longer in the schemas, so the raw collections are used.
const renameFlag = async (Model) => {
    try {
        const result = await Model.collection.updateMany(
            { [OLD_FLAG]: { $exists: true }, [NEW_FLAG]: { $exists: false } },
            { $rename: { [OLD_FLAG]: NEW_FLAG } }
        );
        await Model.collection.updateMany({ [OLD_FLAG]: { $exists: true } }, { $unset: { [OLD_FLAG]: '' } });
        return `${Model.modelName}: ${result.modifiedCount} flag(s) renamed`;
    } catch (err) {
        throw err;
    }
};

const migrateUsers = async () => {
    try {
        const users = User.collection;
        const roleRenamed = await users.updateMany({ role: 'user' }, { $set: { role: 'staff' } });
        const rolesMoved = await users.updateMany(
            { roleId: { $type: 'objectId' }, roles: { $exists: false } },
            [{ $set: { roles: [{ roleId: '$roleId', expiryDate: null }] } }]
        );
        await users.updateMany({ roleId: { $exists: true } }, { $unset: { roleId: '' } });
        const usernamesRemoved = await users.updateMany({ username: { $exists: true } }, { $unset: { username: '' } });
        // Drops indexes no longer in the schema (username, roleId), rebuilds the
        // email / phone / WhatsApp unique indexes to cover live accounts only,
        // and builds the new ones.
        const dropped = await User.syncIndexes();
        return `users: ${roleRenamed.modifiedCount} 'user' -> 'staff', ${rolesMoved.modifiedCount} role(s) moved to the list, `
            + `${usernamesRemoved.modifiedCount} username(s) removed, ${dropped.length} old index(es) dropped`;
    } catch (err) {
        throw err;
    }
};

runSeed('migrateUsersModule', async () => {
    try {
        const lines = [
            await renameModule(),
            await renameFlag(WebsiteMaster),
            await renameFlag(CompanyMaster),
            await migrateUsers()
        ];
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
