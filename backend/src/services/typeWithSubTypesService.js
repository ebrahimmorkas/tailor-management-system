import clothTypeService from './clothTypeService.js';
import clothSubTypeService from './clothSubTypeService.js';
import common from '../utils/common.js';

// The Types of Clothes form saves a type together with its sub types:
//   create - the new type and, in order, the sub types typed with it;
//   edit   - the type, then its sub type list as edited (renamed / repriced,
//            added, removed = deleted, reordered).
// Each step goes through the same service function (checks, list locks,
// numbering) as the single-record endpoints. Everything that can be checked
// up front - sub types switched on, the user's permissions, the per-type
// limit, the type being active - is checked before anything is written, so a
// form that would fail changes nothing.
//
// subAccess: { canWrite, can: { create, edit, delete, reorder } } - this
// vendor's sub type write switch and this user's permissions (controller).

const PERMISSION_TEXT = { create: 'add', edit: 'edit', delete: 'delete', reorder: 'reorder' };

const accessRefusal = (subAccess, needed) => {
    try {
        if (!subAccess?.canWrite) {
            return common.returnResult(false, 403, 'Sub types cannot be changed for your account right now, so the form was not saved. Remove the sub type changes or contact support.');
        }
        const missing = needed.filter((permission) => !subAccess.can?.[permission]);
        if (missing.length) {
            const actions = missing.map((permission) => PERMISSION_TEXT[permission]).join(', ');
            return common.returnResult(false, 403, `You do not have permission to ${actions} sub types, so the form was not saved. Please contact your administrator.`);
        }
        return null;
    } catch (err) {
        throw err;
    }
};

const limitRefusal = (limit, count) => {
    try {
        if (limit === null || count <= limit) return null;
        return common.returnResult(false, 403, `A type can have at most ${limit} sub type(s); the form has ${count}. Remove some or contact support to raise the limit.`);
    } catch (err) {
        throw err;
    }
};

const stepFailure = (result, prefix) => {
    try {
        return common.returnResult(false, result.statusCode, `${prefix}: ${result.message}`);
    } catch (err) {
        throw err;
    }
};

/**
 * New type + its sub types (subTypes: [{ name, price }], in order). If a sub
 * type cannot be added, the new type is deleted again, so nothing half-made
 * is left.
 */
const createTypeWithSubTypes = async (vendorId, companyMasterData, { name, price, precedence, skippedWorkIds, subTypes = [] }, userId, subAccess) => {
    try {
        if (!subTypes.length) return await clothTypeService.createClothType(vendorId, companyMasterData, { name, price, precedence, skippedWorkIds }, userId);

        const refusal = accessRefusal(subAccess, ['create'])
            || limitRefusal(clothSubTypeService.resolveLimit(companyMasterData), subTypes.length);
        if (refusal) return refusal;

        const created = await clothTypeService.createClothType(vendorId, companyMasterData, { name, price, precedence, skippedWorkIds }, userId);
        if (!created.isSuccess) return created;
        const typeId = String(created.meta.type._id);

        for (const subType of subTypes) {
            const result = await clothSubTypeService.createClothSubType(
                vendorId, companyMasterData, { typeId, name: subType.name, price: subType.price }, userId
            );
            if (!result.isSuccess) {
                await clothTypeService.deleteClothType(vendorId, typeId, userId);
                return stepFailure(result, `The type was not saved because sub type "${subType.name}" could not be added`);
            }
        }

        return common.returnResult(true, 201, `Type created with ${subTypes.length} sub type(s)`, {
            type: { ...created.meta.type, subTypeCount: subTypes.length }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Saves the type, then makes its live sub types match `subTypes`
 * ([{ id?, name, price }] in the wanted order; ids already decoded).
 * Undefined subTypes = sub types untouched.
 */
const updateTypeWithSubTypes = async (vendorId, companyMasterData, id, { name, price, precedence, skippedWorkIds, subTypes }, userId, subAccess) => {
    try {
        if (subTypes === undefined) return await clothTypeService.updateClothType(vendorId, id, { name, price, precedence, skippedWorkIds }, userId);

        const type = await clothTypeService.findLiveType(vendorId, id, { _id: 1, status: 1 });
        if (!type) return common.returnResult(false, 404, 'Type not found.');

        const current = await clothSubTypeService.listLiveSubTypesOfType(vendorId, id);
        const currentById = new Map(current.map((subType) => [String(subType._id), subType]));
        const unknown = subTypes.find((entry) => entry.id && !currentById.has(entry.id));
        if (unknown) {
            return common.returnResult(false, 404, `Sub type "${unknown.name}" no longer exists (it may have been deleted or moved). Reload the page and try again.`);
        }

        const keptIds = new Set(subTypes.filter((entry) => entry.id).map((entry) => entry.id));
        const removed = current.filter((subType) => !keptIds.has(String(subType._id)));
        // Renamed or repriced (a missing price on an old record counts as changed).
        const changed = subTypes.filter((entry) => {
            if (!entry.id) return false;
            const saved = currentById.get(entry.id);
            return saved.name !== entry.name || saved.price !== entry.price;
        });
        const added = subTypes.filter((entry) => !entry.id);
        const keptOrder = subTypes.filter((entry) => entry.id).map((entry) => entry.id);
        const currentOrder = current.filter((subType) => keptIds.has(String(subType._id))).map((subType) => String(subType._id));
        const reordered = keptOrder.some((subTypeId, index) => subTypeId !== currentOrder[index])
            || (added.length > 0 && subTypes.findIndex((entry) => !entry.id) < keptOrder.length);

        const needed = [];
        if (added.length) needed.push('create');
        if (changed.length) needed.push('edit');
        if (removed.length) needed.push('delete');
        if (reordered) needed.push('reorder');

        if (needed.length) {
            const refusal = accessRefusal(subAccess, needed)
                || limitRefusal(clothSubTypeService.resolveLimit(companyMasterData), subTypes.length);
            if (refusal) return refusal;
            if (added.length && type.status !== 'A') {
                return common.returnResult(false, 409, 'This type is inactive. Activate it before adding sub types.');
            }
        }

        const updated = await clothTypeService.updateClothType(vendorId, id, { name, price, precedence, skippedWorkIds }, userId);
        if (!updated.isSuccess || !needed.length) return updated;

        const partial = 'The type was saved, but not all sub type changes were';
        for (const subType of removed) {
            const result = await clothSubTypeService.deleteClothSubType(vendorId, String(subType._id), userId);
            if (!result.isSuccess) return stepFailure(result, `${partial} (deleting "${subType.name}")`);
        }
        for (const entry of changed) {
            const result = await clothSubTypeService.updateClothSubType(
                vendorId, companyMasterData, entry.id, { name: entry.name, price: entry.price }, userId
            );
            if (!result.isSuccess) return stepFailure(result, `${partial} (updating "${entry.name}")`);
        }
        const finalIds = [];
        for (const entry of subTypes) {
            if (entry.id) {
                finalIds.push(entry.id);
                continue;
            }
            const result = await clothSubTypeService.createClothSubType(
                vendorId, companyMasterData, { typeId: String(id), name: entry.name, price: entry.price }, userId
            );
            if (!result.isSuccess) return stepFailure(result, `${partial} (adding "${entry.name}")`);
            finalIds.push(String(result.meta.subType._id));
        }

        // New ones were added last - put every sub type at its place in the form
        // (name and price are already saved; they are sent again unchanged).
        if (reordered) {
            const entries = new Map(subTypes.map((entry, index) => [finalIds[index], entry]));
            for (let index = 0; index < finalIds.length; index += 1) {
                const live = await clothSubTypeService.listLiveSubTypesOfType(vendorId, id);
                const atPlace = live[index];
                if (atPlace && String(atPlace._id) === finalIds[index]) continue;
                const result = await clothSubTypeService.updateClothSubType(
                    vendorId, companyMasterData, finalIds[index], { name: entries.get(finalIds[index]).name, precedence: index + 1 }, userId
                );
                if (!result.isSuccess) return stepFailure(result, `${partial} (ordering)`);
            }
        }

        const saved = await clothTypeService.findLiveType(vendorId, id);
        return common.returnResult(true, 200, 'Type and sub types updated successfully', {
            type: { ...saved, subTypeCount: subTypes.length }
        });
    } catch (err) {
        throw err;
    }
};

export default {
    createTypeWithSubTypes,
    updateTypeWithSubTypes
};
