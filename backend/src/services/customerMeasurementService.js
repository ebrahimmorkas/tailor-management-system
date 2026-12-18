import mongoose from 'mongoose';
import CustomerMeasurement, {
    DEFAULT_PROFILE_NAME,
    PROFILE_HISTORY_MAX,
    PROFILES_PER_CLOTH_MAX,
    PROFILE_SOURCES
} from '../models/CustomerMeasurement.js';
import Customer from '../models/Customer.js';
import Order from '../models/Order.js';
import ClothType from '../models/ClothType.js';
import ClothSubType from '../models/ClothSubType.js';
import MeasurementMaster from '../models/MeasurementMaster.js';
import moduleMasterService from './moduleMasterService.js';
import customerService from './customerService.js';
import { LIVE_STATUSES } from './common/precedenceService.js';
import common from '../utils/common.js';
import logger from '../utils/logger.js';

// ---------------------------------------------------------------------------
// Customer Measurements: a customer's saved measurements per cloth, shared by
// the sub types that use the same values. Orders are filled from them and
// keep them up to date; the module's page and the Customers page edit them.
//
//   access   - read (assigned + WebsiteMaster flag), write (+ CompanyMaster
//              flag), multiple (several named profiles per sub type: both
//              masters' isMultipleMeasurementProfilesOn)
//   one profile per sub type when `multiple` is off: a sub type is in at most
//   one live profile of the customer's cloth (the cloth's own block - no sub
//   types - likewise has at most one).
// ---------------------------------------------------------------------------

const MODULE = 'CUSTOMER_MEASUREMENTS';
const MULTIPLE_FLAG = 'isMultipleMeasurementProfilesOn';
const MAX_PROFILES_PER_CUSTOMER = 1000;
const MAX_CLOTH_TYPES = 500;
const MAX_SUB_TYPES = 5000;
const MAX_MEASUREMENTS = 500;
const BY_PRECEDENCE = { precedence: 1, _id: 1 };
const NOT_FOUND = 'Saved measurement not found.';
const CUSTOMER_NOT_FOUND = 'Customer not found.';
const LIST_PROJECTION = Object.freeze({ history: 0 });

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const sameId = (a, b) => {
    try {
        return String(a) === String(b);
    } catch (err) {
        throw err;
    }
};

const idSet = (ids) => {
    try {
        return new Set((ids || []).map(String));
    } catch (err) {
        throw err;
    }
};

// { value } or { error } - never throws for the promise's own failure.
const settle = async (promise) => {
    try {
        return await promise.then((value) => ({ value }), (error) => ({ error }));
    } catch (err) {
        throw err;
    }
};

const toObjectId = (id) => {
    try {
        return new mongoose.Types.ObjectId(String(id));
    } catch (err) {
        throw err;
    }
};

/**
 * What this vendor may do with saved measurements right now.
 * @returns {Promise<{ read: boolean, write: boolean, multiple: boolean }>}
 */
const resolveAccess = async (websiteMasterData, companyMasterData) => {
    try {
        const visible = await moduleMasterService.fetchVisibleModulesForVendor(companyMasterData, websiteMasterData);
        const read = !!visible.isSuccess && visible.meta.modules.some((module) => module.code === MODULE);
        return {
            read,
            write: read && moduleMasterService.isModuleFeatureEnabled(MODULE, websiteMasterData, companyMasterData),
            multiple: read && !!(websiteMasterData?.[MULTIPLE_FLAG] && companyMasterData?.[MULTIPLE_FLAG])
        };
    } catch (err) {
        throw err;
    }
};

// { measurementId string: value } of a profile / an order set.
const valuesOf = (measurements) => {
    try {
        return new Map((measurements || []).filter((m) => m.value).map((m) => [String(m.measurementId), String(m.value)]));
    } catch (err) {
        throw err;
    }
};

const sameValues = (a, b) => {
    try {
        const left = valuesOf(a);
        const right = valuesOf(b);
        if (left.size !== right.size) return false;
        for (const [key, value] of left) if (right.get(key) !== value) return false;
        return true;
    } catch (err) {
        throw err;
    }
};

/**
 * What changed between two versions of a profile, for its history:
 * [{ field, from, to }] - measurements by name, then description, name and
 * sub types.
 */
const diffProfiles = (before, after, subTypeNames = new Map()) => {
    try {
        const changes = [];
        const oldValues = new Map((before?.measurements || []).map((m) => [String(m.measurementId), m]));
        const newValues = new Map((after.measurements || []).map((m) => [String(m.measurementId), m]));
        new Set([...oldValues.keys(), ...newValues.keys()]).forEach((key) => {
            const from = oldValues.get(key)?.value ?? null;
            const to = newValues.get(key)?.value ?? null;
            if (from !== to) changes.push({ field: (newValues.get(key) || oldValues.get(key)).name, from, to });
        });
        if ((before?.description || null) !== (after.description || null)) {
            changes.push({ field: 'Description', from: before?.description || null, to: after.description || null });
        }
        if (before && before.name !== after.name) changes.push({ field: 'Name', from: before.name, to: after.name });
        const namesOf = (ids) => (ids || []).map((id) => subTypeNames.get(String(id)) || 'Sub type').join(', ') || null;
        const oldSubs = [...idSet(before?.subTypeIds)].sort().join();
        const newSubs = [...idSet(after.subTypeIds)].sort().join();
        if (oldSubs !== newSubs) changes.push({ field: 'Sub types', from: namesOf(before?.subTypeIds), to: namesOf(after.subTypeIds) });
        return changes;
    } catch (err) {
        throw err;
    }
};

const historyEntry = (action, source, actor, extra = {}) => {
    try {
        return {
            action,
            source,
            at: new Date(),
            by: actor?._id || null,
            byName: actor?.name || null,
            orderNumber: extra.orderNumber || null,
            note: extra.note || null,
            changes: extra.changes || []
        };
    } catch (err) {
        throw err;
    }
};

const pushHistory = (entry) => {
    try {
        return { history: { $each: [entry], $slice: -PROFILE_HISTORY_MAX } };
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Masters: cloth types / sub types / measurements
// ---------------------------------------------------------------------------

/**
 * Active cloth types (vendor's order) with their active sub types, and the
 * active measurements - what a profile can hold.
 */
const fetchMasters = async (vendorId, includeSubTypes) => {
    try {
        const [types, measurements] = await Promise.all([
            ClothType.find({ vendorId, status: 'A' }, { name: 1 }).sort(BY_PRECEDENCE).limit(MAX_CLOTH_TYPES).lean(),
            MeasurementMaster.find({ vendorId, status: 'A' }, { name: 1, code: 1 }).sort(BY_PRECEDENCE).limit(MAX_MEASUREMENTS).lean()
        ]);
        const subTypes = includeSubTypes && types.length
            ? await ClothSubType.find({ vendorId, clothTypeId: { $in: types.map((t) => t._id) }, status: 'A' }, { name: 1, clothTypeId: 1 })
                .sort({ clothTypeId: 1, ...BY_PRECEDENCE })
                .limit(MAX_SUB_TYPES)
                .lean()
            : [];
        const byType = new Map();
        subTypes.forEach((subType) => {
            const key = String(subType.clothTypeId);
            if (!byType.has(key)) byType.set(key, []);
            byType.get(key).push({ _id: subType._id, name: subType.name });
        });
        return {
            clothTypes: types.map((type) => ({ _id: type._id, name: type.name, subTypes: byType.get(String(type._id)) || [] })),
            measurements
        };
    } catch (err) {
        throw err;
    }
};

// Sub types are shown only while Types of Clothes' sub types are on.
const subTypesOn = (websiteMasterData, companyMasterData) => {
    try {
        return !!(websiteMasterData?.isSubTypesOfClothesFeatureOn && companyMasterData?.isSubTypesOfClothesFeatureOn);
    } catch (err) {
        throw err;
    }
};

/**
 * The page's pickers: cloth types with sub types, measurements, and what the
 * vendor may do (several profiles, write, create customers).
 */
const fetchFormData = async (vendorId, websiteMasterData, companyMasterData, companySettingsData) => {
    try {
        const access = await resolveAccess(websiteMasterData, companyMasterData);
        const masters = await fetchMasters(vendorId, subTypesOn(websiteMasterData, companyMasterData));
        const canCreateCustomer = moduleMasterService.isModuleFeatureEnabled('CUSTOMERS', websiteMasterData, companyMasterData);
        return common.returnResult(true, 200, 'Form data fetched successfully', {
            ...masters,
            access,
            customerConfig: canCreateCustomer ? customerService.buildFormConfig(companyMasterData, companySettingsData) : null
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const findCustomer = async (vendorId, customerId) => {
    try {
        return await Customer.findOne({ _id: customerId, vendorId, status: { $in: LIVE_STATUSES } }, { name: 1, billNumber: 1, phoneNumber: 1, status: 1 }).lean();
    } catch (err) {
        throw err;
    }
};

// A customer's live profiles, cloth by cloth (newest change first).
const loadProfiles = async (vendorId, customerId, projection = LIST_PROJECTION) => {
    try {
        return await CustomerMeasurement.find({ vendorId, customerId, status: 'A' }, projection)
            .sort({ clothTypeName: 1, updatedAt: -1 })
            .limit(MAX_PROFILES_PER_CUSTOMER)
            .lean();
    } catch (err) {
        throw err;
    }
};

/** One customer with every saved measurement of theirs. */
const fetchCustomerProfiles = async (vendorId, customerId) => {
    try {
        const customer = await findCustomer(vendorId, customerId);
        if (!customer) return common.returnResult(false, 404, CUSTOMER_NOT_FOUND);
        const profiles = await loadProfiles(vendorId, customerId);
        return common.returnResult(true, 200, 'Saved measurements fetched successfully', { customer, profiles });
    } catch (err) {
        throw err;
    }
};

/** One profile's history (newest first). */
const fetchProfileHistory = async (vendorId, id) => {
    try {
        const profile = await CustomerMeasurement.findOne({ _id: id, vendorId, status: { $ne: 'D' } }, { history: 1, name: 1, clothTypeName: 1 }).lean();
        if (!profile) return common.returnResult(false, 404, NOT_FOUND);
        return common.returnResult(true, 200, 'History fetched successfully', { history: [...profile.history].reverse() });
    } catch (err) {
        throw err;
    }
};

// The customer's newest live order, as much as a new order can be filled from.
const LAST_ORDER_PROJECTION = Object.freeze({
    orderNumber: 1,
    orderDate: 1,
    'items.clothTypeId': 1,
    'items.includeEmbroidery': 1,
    'items.includeMakkhi': 1,
    'items.blocks.subTypeId': 1,
    'items.blocks.sets.description': 1,
    'items.blocks.sets.quantity': 1,
    'items.blocks.sets.embroideries.designId': 1,
    'items.blocks.sets.embroideries.pieces': 1,
    'items.blocks.sets.makkhis.designId': 1,
    'items.blocks.sets.makkhis.pieces': 1,
    'items.blocks.sets.fabrics.source': 1,
    'items.blocks.sets.fabrics.fabricId': 1,
    'items.blocks.sets.fabrics.metersPerPiece': 1,
    'items.blocks.sets.fabrics.pieces': 1
});

/**
 * What the order screen can fill a new order from once its customer is
 * picked: the customer's saved measurements (when the module is readable)
 * and their newest order (clothes, fabric, designs - never its prices).
 * @param {Object} [options] - { excludeOrderId } (editing: not the order itself)
 */
const fetchPrefetch = async (vendorId, customerId, websiteMasterData, companyMasterData, { excludeOrderId = null } = {}) => {
    try {
        const customer = await findCustomer(vendorId, customerId);
        if (!customer) return common.returnResult(false, 404, CUSTOMER_NOT_FOUND);
        const access = await resolveAccess(websiteMasterData, companyMasterData);
        const orderFilter = { vendorId, customerId, status: { $in: LIVE_STATUSES } };
        if (excludeOrderId) orderFilter._id = { $ne: excludeOrderId };
        const [profiles, lastOrder] = await Promise.all([
            access.read ? loadProfiles(vendorId, customerId) : [],
            Order.findOne(orderFilter, LAST_ORDER_PROJECTION).sort({ orderDate: -1, _id: -1 }).lean()
        ]);
        return common.returnResult(true, 200, 'Customer data fetched successfully', { access, profiles, lastOrder });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Checking what is saved
// ---------------------------------------------------------------------------

/**
 * The profile's cloth, sub types and measurement values checked against the
 * masters. Returns { result } (refusal) or { clothType, subTypeIds,
 * subTypeNames, measurements }.
 */
const resolveProfileParts = async (vendorId, { clothTypeId, subTypeIds, measurements }, keptSubTypeIds = []) => {
    try {
        const clothType = await ClothType.findOne({ _id: clothTypeId, vendorId, status: { $in: LIVE_STATUSES } }, { name: 1 }).lean();
        if (!clothType) return { result: common.returnResult(false, 404, 'This cloth is no longer in Types of Clothes.') };

        const wanted = [...idSet(subTypeIds)];
        const subTypes = wanted.length
            ? await ClothSubType.find({ _id: { $in: wanted }, vendorId, clothTypeId: clothType._id, status: { $in: LIVE_STATUSES } }, { name: 1 }).lean()
            : [];
        // A sub type the profile already has stays even if it is no longer active.
        const kept = idSet(keptSubTypeIds);
        const found = idSet(subTypes.map((s) => s._id));
        if (wanted.some((id) => !found.has(id) && !kept.has(id))) {
            return { result: common.returnResult(false, 400, `A sub type picked is not a sub type of ${clothType.name}, or no longer active.`) };
        }

        const ids = (measurements || []).map((m) => m.measurementId);
        const masters = ids.length
            ? await MeasurementMaster.find({ _id: { $in: ids }, vendorId, status: { $in: LIVE_STATUSES } }, { name: 1, code: 1 }).lean()
            : [];
        const byId = new Map(masters.map((m) => [String(m._id), m]));
        const saved = [];
        for (const entry of measurements || []) {
            const value = String(entry.value ?? '').trim();
            if (!value) continue;
            const master = byId.get(String(entry.measurementId));
            if (!master) return { result: common.returnResult(false, 400, 'A measurement field is no longer in Measurement Master. Reload the page.') };
            saved.push({ measurementId: master._id, name: master.name, code: master.code || null, value });
        }
        return {
            clothType,
            subTypeIds: wanted.map(toObjectId),
            subTypeNames: new Map(subTypes.map((s) => [String(s._id), s.name])),
            measurements: saved
        };
    } catch (err) {
        throw err;
    }
};

/**
 * Refusal when the profile would clash with the customer's other profiles of
 * that cloth, else null:
 *   one profile per sub type (multiple off) - no sub type in two profiles,
 *     and only one for the cloth's own block;
 *   several (multiple on) - names unique, at most PROFILES_PER_CLOTH_MAX.
 */
const checkClash = async (vendorId, { customerId, clothTypeId, subTypeIds, name, excludeId = null }, multiple) => {
    try {
        const filter = { vendorId, customerId, clothTypeId, status: 'A' };
        if (excludeId) filter._id = { $ne: excludeId };
        const others = await CustomerMeasurement.find(filter, { name: 1, subTypeIds: 1 }).lean();
        if (multiple) {
            if (others.length >= PROFILES_PER_CLOTH_MAX) {
                return common.returnResult(false, 409, `At most ${PROFILES_PER_CLOTH_MAX} saved measurements per cloth for one customer.`);
            }
            const key = name.trim().toLowerCase();
            if (others.some((p) => p.name.trim().toLowerCase() === key)) {
                return common.returnResult(false, 409, `This customer already has measurements named "${name}" for this cloth.`);
            }
            return null;
        }
        const mine = idSet(subTypeIds);
        if (mine.size === 0) {
            if (others.some((p) => (p.subTypeIds || []).length === 0)) {
                return common.returnResult(false, 409, 'This customer already has saved measurements for this cloth. Change those instead.');
            }
            return null;
        }
        const taken = others.find((p) => (p.subTypeIds || []).some((id) => mine.has(String(id))));
        if (taken) {
            return common.returnResult(false, 409, 'A sub type picked already has saved measurements for this customer. Change those, or take the sub type out of them first.');
        }
        return null;
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Changing - from the module's page / the Customers page
// ---------------------------------------------------------------------------

/**
 * @param {Object} data - validated createProfileSchema, ids decoded
 */
const createProfile = async (vendorId, data, actor, access) => {
    try {
        const customer = await findCustomer(vendorId, data.customerId);
        if (!customer) return common.returnResult(false, 404, CUSTOMER_NOT_FOUND);
        const parts = await resolveProfileParts(vendorId, data);
        if (parts.result) return parts.result;
        if (parts.measurements.length === 0 && !data.description) {
            return common.returnResult(false, 400, 'Enter at least one measurement or a description.');
        }
        const name = access.multiple ? (data.name || DEFAULT_PROFILE_NAME) : DEFAULT_PROFILE_NAME;
        const clash = await checkClash(vendorId, { customerId: customer._id, clothTypeId: parts.clothType._id, subTypeIds: parts.subTypeIds, name }, access.multiple);
        if (clash) return clash;

        const doc = {
            vendorId,
            customerId: customer._id,
            clothTypeId: parts.clothType._id,
            clothTypeName: parts.clothType.name,
            subTypeIds: parts.subTypeIds,
            name,
            measurements: parts.measurements,
            description: data.description || null,
            status: 'A',
            createdBy: actor._id || null,
            activeMarkedBy: actor._id || null,
            activeMarkedDate: new Date()
        };
        doc.history = [historyEntry('CREATED', PROFILE_SOURCES.MANUAL, actor, { changes: diffProfiles(null, doc, parts.subTypeNames) })];
        const created = await CustomerMeasurement.create(doc);
        return common.returnResult(true, 201, `Measurements saved for ${customer.name || `bill ${customer.billNumber}`}.`, { profile: created.toObject() });
    } catch (err) {
        throw err;
    }
};

/**
 * Changes values, description, name and the sub types sharing them.
 * @param {Object} data - validated updateProfileSchema, ids decoded
 */
const updateProfile = async (vendorId, id, data, actor, access) => {
    try {
        const profile = await CustomerMeasurement.findOne({ _id: id, vendorId, status: 'A' }, LIST_PROJECTION).lean();
        if (!profile) return common.returnResult(false, 404, NOT_FOUND);
        const parts = await resolveProfileParts(vendorId, { ...data, clothTypeId: profile.clothTypeId }, profile.subTypeIds);
        if (parts.result) return parts.result;
        if (parts.measurements.length === 0 && !data.description) {
            return common.returnResult(false, 400, 'Enter at least one measurement or a description. To remove them all, delete these measurements.');
        }
        const name = access.multiple ? (data.name || profile.name) : profile.name;
        const clash = await checkClash(vendorId, {
            customerId: profile.customerId, clothTypeId: profile.clothTypeId, subTypeIds: parts.subTypeIds, name, excludeId: profile._id
        }, access.multiple);
        if (clash) return clash;

        const next = { subTypeIds: parts.subTypeIds, name, measurements: parts.measurements, description: data.description || null };
        const changes = diffProfiles(profile, next, parts.subTypeNames);
        if (changes.length === 0) return common.returnResult(true, 200, 'Nothing changed.', { profile });
        const updated = await CustomerMeasurement.findOneAndUpdate(
            { _id: profile._id, vendorId, status: 'A', updatedAt: profile.updatedAt },
            { $set: { ...next, updatedBy: actor._id || null }, $push: pushHistory(historyEntry('UPDATED', PROFILE_SOURCES.MANUAL, actor, { changes })) },
            { returnDocument: 'after', projection: LIST_PROJECTION, runValidators: true }
        ).lean();
        if (!updated) return common.returnResult(false, 409, 'These measurements were just changed by someone else. Reload and try again.');
        return common.returnResult(true, 200, 'Measurements updated.', { profile: updated });
    } catch (err) {
        throw err;
    }
};

const deleteProfile = async (vendorId, id, actor) => {
    try {
        const now = new Date();
        const deleted = await CustomerMeasurement.findOneAndUpdate(
            { _id: id, vendorId, status: 'A' },
            {
                $set: { status: 'D', deletedAt: now, deletedBy: actor._id || null, updatedBy: actor._id || null },
                $push: pushHistory(historyEntry('DELETED', PROFILE_SOURCES.MANUAL, actor))
            },
            { projection: { _id: 1 } }
        ).lean();
        if (!deleted) return common.returnResult(false, 404, NOT_FOUND);
        return common.returnResult(true, 200, 'Saved measurements deleted.');
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// From an order: keeping the profiles up to date
// ---------------------------------------------------------------------------

// The order set as profile parts (already checked by the order).
const setParts = (set) => {
    try {
        return {
            measurements: (set.measurements || []).map((m) => ({ measurementId: m.measurementId, name: m.name, code: m.code || null, value: m.value })),
            description: set.description || null
        };
    } catch (err) {
        throw err;
    }
};

/**
 * Saves one set of an order to the customer's profiles (see orderValidations
 * setProfile): the chosen profile updated (for every sub type sharing it, or
 * this sub type split off with its own values), linked when another sub type's
 * profile is used unchanged, or a new one created.
 * @returns {Promise<string|null>} what was done, for the order's message
 */
const saveOrderSet = async (vendorId, ctx, { clothTypeId, clothTypeName, subTypeId, set, choice }) => {
    try {
        const { customerId, actor, access, orderId, orderNumber } = ctx;
        const parts = setParts(set);
        if (parts.measurements.length === 0 && !parts.description) return null;
        const meta = { orderNumber };
        const blockSubs = subTypeId ? [toObjectId(subTypeId)] : [];
        const covers = (profile) => (subTypeId
            ? (profile.subTypeIds || []).some((id) => sameId(id, subTypeId))
            : (profile.subTypeIds || []).length === 0);
        const orderFields = { lastOrderId: orderId, lastOrderNumber: orderNumber, updatedBy: actor._id || null };

        let profile = null;
        if (choice.profileId) {
            profile = await CustomerMeasurement.findOne({ _id: choice.profileId, vendorId, customerId, clothTypeId, status: 'A' }, LIST_PROJECTION).lean();
        }
        // One profile per sub type: the sub type's own profile, if it has one.
        if (!profile && !access.multiple) {
            const filter = { vendorId, customerId, clothTypeId, status: 'A' };
            filter.subTypeIds = subTypeId ? toObjectId(subTypeId) : { $size: 0 };
            profile = await CustomerMeasurement.findOne(filter, LIST_PROJECTION).lean();
        }

        const createNew = async (name, note) => {
            const doc = {
                vendorId,
                customerId,
                clothTypeId,
                clothTypeName,
                subTypeIds: blockSubs,
                name,
                ...parts,
                ...orderFields,
                status: 'A',
                createdBy: actor._id || null,
                activeMarkedBy: actor._id || null,
                activeMarkedDate: new Date()
            };
            if (access.multiple) {
                const clash = await checkClash(vendorId, { customerId, clothTypeId, subTypeIds: blockSubs, name }, true);
                if (clash) return null;
            }
            doc.history = [historyEntry('CREATED', PROFILE_SOURCES.ORDER, actor, { ...meta, note, changes: diffProfiles(null, doc) })];
            await CustomerMeasurement.create(doc);
            return 'saved';
        };

        if (!profile) {
            const taken = access.multiple ? await CustomerMeasurement.countDocuments({ vendorId, customerId, clothTypeId, status: 'A' }) : 0;
            return await createNew(access.multiple ? (choice.name || (taken ? `Profile ${taken + 1}` : DEFAULT_PROFILE_NAME)) : DEFAULT_PROFILE_NAME, null);
        }

        const unchanged = sameValues(profile.measurements, parts.measurements) && (profile.description || null) === parts.description;
        const shared = covers(profile) ? (profile.subTypeIds || []).length > 1 : true;

        // This sub type gets its own values; the profile keeps the others'.
        if (!unchanged && choice.scope === 'ONLY_THIS' && shared) {
            if (covers(profile)) {
                await CustomerMeasurement.updateOne(
                    { _id: profile._id, vendorId },
                    {
                        $pull: { subTypeIds: toObjectId(subTypeId) },
                        $set: { updatedBy: actor._id || null },
                        $push: pushHistory(historyEntry('SUB_TYPES_CHANGED', PROFILE_SOURCES.ORDER, actor, { ...meta, note: 'A sub type got its own measurements' }))
                    }
                );
            }
            const name = access.multiple ? (choice.name || `${profile.name} (${set.subTypeName || 'own'})`).slice(0, 50) : DEFAULT_PROFILE_NAME;
            return await createNew(name, `Split from "${profile.name}"`);
        }

        const next = {
            ...parts,
            subTypeIds: covers(profile) ? profile.subTypeIds : [...(profile.subTypeIds || []), ...blockSubs]
        };
        // One profile per sub type: the sub type leaves any other profile it was in.
        if (!covers(profile) && subTypeId && !access.multiple) {
            await CustomerMeasurement.updateMany(
                { vendorId, customerId, clothTypeId, status: 'A', _id: { $ne: profile._id }, subTypeIds: toObjectId(subTypeId) },
                { $pull: { subTypeIds: toObjectId(subTypeId) } }
            );
        }
        const changes = diffProfiles(profile, { ...profile, ...next }, new Map(subTypeId ? [[String(subTypeId), set.subTypeName || 'Sub type']] : []));
        if (changes.length === 0) {
            await CustomerMeasurement.updateOne({ _id: profile._id, vendorId }, { $set: orderFields });
            return null;
        }
        await CustomerMeasurement.updateOne(
            { _id: profile._id, vendorId },
            {
                $set: { ...next, ...orderFields },
                $push: pushHistory(historyEntry(unchanged ? 'SUB_TYPES_CHANGED' : 'UPDATED', PROFILE_SOURCES.ORDER, actor, { ...meta, changes }))
            }
        );
        return 'saved';
    } catch (err) {
        throw err;
    }
};

/**
 * After an order is saved: every set's saved-measurement choice applied.
 * Never fails the order - a problem is logged and reported in the message.
 * @param {Object} order - the saved order ({ _id, orderNumber, customerId, items })
 * @param {Array} requestItems - the request's items (ids decoded), same order as order.items
 * @returns {Promise<string>} a note for the user ('' when nothing to say)
 */
const syncFromOrder = async (vendorId, order, requestItems, actor, websiteMasterData, companyMasterData) => {
    try {
        if (!order?.customerId) return '';
        const access = await resolveAccess(websiteMasterData, companyMasterData);
        if (!access.write) return '';
        const ctx = { customerId: order.customerId, actor, access, orderId: order._id, orderNumber: order.orderNumber };
        let saved = 0;
        let failed = 0;
        for (const [itemIndex, item] of order.items.entries()) {
            const requestItem = requestItems[itemIndex];
            for (const [blockIndex, block] of item.blocks.entries()) {
                const requestBlock = requestItem?.blocks?.[blockIndex];
                for (const [setIndex, set] of block.sets.entries()) {
                    const choice = requestBlock?.sets?.[setIndex]?.profile;
                    if (!choice || choice.action !== 'SAVE') continue;
                    // The order is already saved: a failure here is only reported.
                    const outcome = await settle(saveOrderSet(vendorId, ctx, {
                        clothTypeId: item.clothTypeId,
                        clothTypeName: item.clothTypeName,
                        subTypeId: block.subTypeId || null,
                        set: { ...set, subTypeName: block.subTypeName },
                        choice
                    }));
                    if (outcome.error) {
                        failed += 1;
                        logger.logWarning('customerMeasurementService: syncFromOrder - a set could not be saved', { error: outcome.error, orderId: String(order._id) });
                    } else if (outcome.value) {
                        saved += 1;
                    }
                }
            }
        }
        if (failed) return ` ${failed} saved measurement(s) could not be updated - check Customer Measurements.`;
        return saved ? ' Saved measurements updated.' : '';
    } catch (err) {
        throw err;
    }
};

// Customers search / add for the module's page (the Customers module's own rules).
const searchCustomers = async (vendorId, companyMasterData, query) => {
    try {
        return await customerService.searchCustomersForPicker(vendorId, companyMasterData, query);
    } catch (err) {
        throw err;
    }
};

const createCustomer = async (vendorId, companyMasterData, companySettingsData, data, userId) => {
    try {
        return await customerService.createCustomer(vendorId, companyMasterData, companySettingsData, data, userId);
    } catch (err) {
        throw err;
    }
};

export default {
    resolveAccess,
    fetchFormData,
    fetchCustomerProfiles,
    fetchProfileHistory,
    fetchPrefetch,
    createProfile,
    updateProfile,
    deleteProfile,
    syncFromOrder,
    searchCustomers,
    createCustomer,
    diffProfiles,
    historyEntry
};
