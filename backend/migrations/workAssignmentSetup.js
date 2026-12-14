import FlowMaster from '../src/models/FlowMaster.js';
import WorkMaster from '../src/models/WorkMaster.js';
import Order from '../src/models/Order.js';
import orderProgressService from '../src/services/orderProgressService.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration for Work Assignment (safe to re-run - only what is
// missing is filled in):
//   1. Flow Master steps typed by hand are linked to the vendor's work of
//      the same name (ignoring case). Steps with no such work stay "not
//      linked" - Flow Master shows them so the vendor can pick the work.
//   2. Every measurement set of every order gets its stable key.
//   3. Every cloth of an order that has no flow yet gets the vendor's
//      default flow; the order gets its work stage (PENDING) and delivered
//      quantity (0).
//
//   npm run migrate:work-assignment   (also part of npm run seed:dev)
const BATCH_SIZE = 200;

const linkFlowSteps = async () => {
    try {
        const flows = await FlowMaster.find({ 'steps.workId': { $in: [null] } }, { vendorId: 1, steps: 1 }).lean();
        const worksByVendor = new Map();
        let linked = 0;
        let unlinked = 0;
        for (const flow of flows) {
            const vendorKey = String(flow.vendorId);
            if (!worksByVendor.has(vendorKey)) {
                const works = await WorkMaster.find({ vendorId: flow.vendorId, status: { $in: ['A', 'I'] } }, { nameKey: 1, name: 1 }).lean();
                worksByVendor.set(vendorKey, new Map(works.map((work) => [work.nameKey, work])));
            }
            const works = worksByVendor.get(vendorKey);
            const used = new Set(flow.steps.filter((step) => step.workId).map((step) => String(step.workId)));
            const steps = flow.steps.map((step) => {
                if (step.workId) return step;
                const work = works.get(step.name.trim().toLowerCase());
                if (!work || used.has(String(work._id))) {
                    unlinked += 1;
                    return { workId: null, name: step.name };
                }
                used.add(String(work._id));
                linked += 1;
                return { workId: work._id, name: work.name };
            });
            await FlowMaster.updateOne({ _id: flow._id }, { $set: { steps } }, { timestamps: false });
        }
        return `flow steps: ${linked} linked to works, ${unlinked} left to pick by hand`;
    } catch (err) {
        throw err;
    }
};

// The vendor's default flow as an order keeps it (cached per vendor).
const defaultFlowOf = async (cache, vendorId) => {
    try {
        const key = String(vendorId);
        if (!cache.has(key)) cache.set(key, await orderProgressService.fetchDefaultFlowSnapshot(vendorId));
        return cache.get(key);
    } catch (err) {
        throw err;
    }
};

const fillOrders = async () => {
    try {
        const filter = {
            $or: [
                { 'items.blocks.sets.key': { $in: [null] } },
                { 'items.flow': { $exists: false } },
                { workStage: { $exists: false } }
            ]
        };
        const cursor = Order.find(filter, { vendorId: 1, items: 1, workStage: 1, deliveredQuantity: 1 }).lean().cursor({ batchSize: BATCH_SIZE });
        const flows = new Map();
        let count = 0;
        for await (const order of cursor) {
            let changed = false;
            for (const item of order.items) {
                if (item.flow === undefined) {
                    item.flow = await defaultFlowOf(flows, order.vendorId);
                    changed = true;
                }
                item.blocks.forEach((block) => block.sets.forEach((set) => {
                    if (!set.key) {
                        set.key = orderProgressService.newSetKey();
                        changed = true;
                    }
                }));
            }
            const update = {};
            if (changed) update.items = order.items;
            if (!order.workStage) update.workStage = 'PENDING';
            if (order.deliveredQuantity === undefined) update.deliveredQuantity = 0;
            if (Object.keys(update).length > 0) {
                await Order.updateOne({ _id: order._id }, { $set: update }, { timestamps: false });
                count += 1;
            }
        }
        return `orders: ${count} filled in`;
    } catch (err) {
        throw err;
    }
};

runSeed('migrateWorkAssignment', async () => {
    const steps = await linkFlowSteps();
    const orders = await fillOrders();
    return { message: `${steps}; ${orders}` };
});
