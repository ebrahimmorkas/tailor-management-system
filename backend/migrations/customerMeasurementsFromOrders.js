import mongoose from 'mongoose';
import Order from '../src/models/Order.js';
import CompanyMaster from '../src/models/CompanyMaster.js';
import WebsiteMaster from '../src/models/WebsiteMaster.js';
import CustomerMeasurement, { DEFAULT_PROFILE_NAME, PROFILE_SOURCES, PROFILES_PER_CLOTH_MAX } from '../src/models/CustomerMeasurement.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration: every customer gets saved measurements (Customer
// Measurements) from their LATEST order, so the next order can be filled
// from them straight away.
//
//   npm run migrate:customer-measurements      (also run by npm run seed:dev)
//
// Per cloth of that order:
//   one profile per sub type (vendor's isMultipleMeasurementProfilesOn off):
//     each sub type's FIRST measurement set with values; sub types with the
//     very same values share one profile (Kurta A and B the same, C its own)
//   several profiles allowed: every DIFFERENT set becomes its own profile,
//     "Profile 1", "Profile 2", ... (rename them later to Self / Son ...)
// A customer who already has saved measurements for a cloth is skipped for
// that cloth, so it is safe to re-run. Orders are read one customer at a
// time (a cursor), so memory stays flat on a big database.

const LIVE = ['A', 'I'];

// A set's values as a comparable key ('' = nothing saved on it).
const keyOf = (set) => {
    const values = (set.measurements || [])
        .filter((m) => m.value)
        .map((m) => `${String(m.measurementId)}=${m.value}`)
        .sort()
        .join('|');
    return values || set.description ? `${values}#${set.description || ''}` : '';
};

const profileDoc = (vendorId, order, item, subTypeIds, set, name) => ({
    vendorId,
    customerId: order.customerId,
    clothTypeId: item.clothTypeId,
    clothTypeName: item.clothTypeName,
    subTypeIds,
    name,
    measurements: (set.measurements || []).filter((m) => m.value).map((m) => ({
        measurementId: m.measurementId, name: m.name, code: m.code || null, value: m.value
    })),
    description: set.description || null,
    lastOrderId: order._id,
    lastOrderNumber: order.orderNumber,
    status: 'A',
    activeMarkedDate: new Date(),
    history: [{
        action: 'CREATED',
        source: PROFILE_SOURCES.MIGRATION,
        at: new Date(),
        orderNumber: order.orderNumber,
        note: 'Taken from the latest order',
        changes: []
    }]
});

// The profiles one cloth of the latest order gives.
const profilesOfItem = (vendorId, order, item, multiple) => {
    const docs = [];
    if (multiple) {
        // Every different set: its own profile, with the sub types using it.
        const byKey = new Map();
        item.blocks.forEach((block) => block.sets.forEach((set) => {
            const key = keyOf(set);
            if (!key) return;
            if (!byKey.has(key)) byKey.set(key, { set, subTypeIds: [] });
            const entry = byKey.get(key);
            if (block.subTypeId && !entry.subTypeIds.some((id) => String(id) === String(block.subTypeId))) entry.subTypeIds.push(block.subTypeId);
        }));
        [...byKey.values()].slice(0, PROFILES_PER_CLOTH_MAX).forEach((entry, index, all) => {
            const name = all.length === 1 ? DEFAULT_PROFILE_NAME : `Profile ${index + 1}`;
            docs.push(profileDoc(vendorId, order, item, entry.subTypeIds, entry.set, name));
        });
        return docs;
    }
    // One per sub type: its first set with values; the same values shared.
    const byKey = new Map();
    item.blocks.forEach((block) => {
        const set = block.sets.find((s) => keyOf(s));
        if (!set) return;
        const key = block.subTypeId ? keyOf(set) : `base:${keyOf(set)}`;
        if (!byKey.has(key)) byKey.set(key, { set, subTypeIds: [] });
        if (block.subTypeId) byKey.get(key).subTypeIds.push(block.subTypeId);
    });
    byKey.forEach((entry) => docs.push(profileDoc(vendorId, order, item, entry.subTypeIds, entry.set, DEFAULT_PROFILE_NAME)));
    return docs;
};

runSeed('customerMeasurementsFromOrders', async () => {
    try {
        await CustomerMeasurement.createIndexes();
        const website = await WebsiteMaster.findOne({}, { isMultipleMeasurementProfilesOn: 1 }).lean();
        const masters = await CompanyMaster.find({}, { vendorId: 1, isMultipleMeasurementProfilesOn: 1 }).lean();
        let customers = 0;
        let created = 0;
        for (const master of masters) {
            const vendorId = master.vendorId;
            const multiple = !!(website?.isMultipleMeasurementProfilesOn && master.isMultipleMeasurementProfilesOn);
            // The latest live order of every customer of this vendor.
            const cursor = Order.aggregate([
                { $match: { vendorId: new mongoose.Types.ObjectId(String(vendorId)), status: { $in: LIVE }, customerId: { $ne: null } } },
                { $sort: { customerId: 1, orderDate: -1, _id: -1 } },
                { $group: { _id: '$customerId', orderId: { $first: '$_id' } } }
            ]).allowDiskUse(true).cursor({ batchSize: 200 });
            for await (const row of cursor) {
                const order = await Order.findById(row.orderId, { orderNumber: 1, customerId: 1, items: 1 }).lean();
                if (!order) continue;
                const existing = await CustomerMeasurement.find({ vendorId, customerId: order.customerId, status: 'A' }, { clothTypeId: 1 }).lean();
                const done = new Set(existing.map((p) => String(p.clothTypeId)));
                const docs = order.items
                    .filter((item) => !done.has(String(item.clothTypeId)))
                    .flatMap((item) => profilesOfItem(vendorId, order, item, multiple));
                if (docs.length === 0) continue;
                await CustomerMeasurement.insertMany(docs, { ordered: false });
                customers += 1;
                created += docs.length;
            }
        }
        return { message: `${created} saved measurement(s) created for ${customers} customer(s)` };
    } catch (err) {
        throw err;
    }
});
