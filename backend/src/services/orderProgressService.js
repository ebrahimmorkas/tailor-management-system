import crypto from 'node:crypto';
import Order, { ORDER_WORK_STAGES } from '../models/Order.js';
import FlowMaster from '../models/FlowMaster.js';
import WorkMaster from '../models/WorkMaster.js';
import WorkAssignment, { WORK_STATUSES, HOLDING_WORK_STATUSES, OPEN_WORK_STATUSES } from '../models/WorkAssignment.js';
import { LIVE_STATUSES } from './common/precedenceService.js';
import clothTypeService from './clothTypeService.js';
import common from '../utils/common.js';

// ---------------------------------------------------------------------------
// What the order screens and the work screens share:
//   - set keys: every measurement set gets a stable random key, kept across
//     edits, which work assignments and deliveries point at;
//   - the flow a cloth follows (copied in from Flow Master);
//   - piece counts per set and work, how many pieces are ready, and the
//     order's work stage (PENDING / IN_WORK / READY / DELIVERED);
//   - what an order edit / delete may not break.
// Kept apart from orderService and workAssignmentService so both can use it.
// ---------------------------------------------------------------------------

const SET_KEY_BYTES = 9;

const newSetKey = () => {
    try {
        return crypto.randomBytes(SET_KEY_BYTES).toString('base64url');
    } catch (err) {
        throw err;
    }
};

// One block (cloth › sub type) of an order.
const blockKeyOf = (clothTypeId, subTypeId) => {
    try {
        return `${String(clothTypeId)}:${subTypeId ? String(subTypeId) : ''}`;
    } catch (err) {
        throw err;
    }
};

// One measurement set of an order.
const lineKeyOf = (clothTypeId, subTypeId, setKey) => {
    try {
        return `${blockKeyOf(clothTypeId, subTypeId)}:${setKey}`;
    } catch (err) {
        throw err;
    }
};

/**
 * Gives every set of `items` (ids decoded) its key, in place: on an edit a
 * key the set already had in the SAME block of `current` is kept (once);
 * everything else - a new order, a new set, an unknown key - gets a new one.
 */
const assignSetKeys = (items, current = null) => {
    try {
        const known = new Map();
        (current?.items || []).forEach((item) => item.blocks.forEach((block) => {
            known.set(blockKeyOf(item.clothTypeId, block.subTypeId), new Set(block.sets.map((set) => set.key).filter(Boolean)));
        }));
        items.forEach((item) => item.blocks.forEach((block) => {
            const free = known.get(blockKeyOf(item.clothTypeId, block.subTypeId)) || new Set();
            block.sets.forEach((set) => {
                if (set.key && free.has(set.key)) {
                    free.delete(set.key);
                } else {
                    // eslint-disable-next-line no-param-reassign
                    set.key = newSetKey();
                }
            });
        }));
        return items;
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Flows
// ---------------------------------------------------------------------------

/**
 * A flow as an order item keeps it: { flowId, name, steps: [{ workId, name }] }
 * - only steps linked to a live work. null when none is left.
 */
const toFlowSnapshot = async (vendorId, flow) => {
    try {
        if (!flow) return null;
        const ids = (flow.steps || []).filter((step) => step.workId).map((step) => step.workId);
        if (ids.length === 0) return null;
        const works = await WorkMaster.find({ _id: { $in: ids }, vendorId, status: { $in: LIVE_STATUSES } }, { name: 1 }).lean();
        const byId = new Map(works.map((work) => [String(work._id), work]));
        const steps = ids.filter((id) => byId.has(String(id))).map((id) => ({ workId: id, name: byId.get(String(id)).name }));
        if (steps.length === 0) return null;
        return { flowId: flow._id, name: flow.name, steps };
    } catch (err) {
        throw err;
    }
};

// The vendor's default flow as an order item keeps it, or null.
const fetchDefaultFlowSnapshot = async (vendorId) => {
    try {
        const flow = await FlowMaster.findOne({ vendorId, isDefault: true, status: 'A' }, { name: 1, steps: 1 }).lean();
        return await toFlowSnapshot(vendorId, flow);
    } catch (err) {
        throw err;
    }
};

/**
 * A flow snapshot without the works a cloth skips (Set of workId strings,
 * from Types of Clothes). null when no step is left.
 */
const withoutSkippedWorks = (snapshot, skipped) => {
    try {
        if (!snapshot || !skipped?.size) return snapshot;
        const steps = snapshot.steps.filter((step) => !skipped.has(String(step.workId)));
        return steps.length ? { ...snapshot, steps } : null;
    } catch (err) {
        throw err;
    }
};

/**
 * Sets each built item's flow, in place: an item the order already had keeps
 * its flow (edit); a new one gets the default flow, less the works its cloth
 * skips.
 */
const applyItemFlows = async (vendorId, builtItems, current = null) => {
    try {
        const kept = new Map((current?.items || []).map((item) => [String(item.clothTypeId), item.flow || null]));
        const fresh = builtItems.filter((item) => !kept.has(String(item.clothTypeId)));
        const [defaultFlow, skippedByType] = fresh.length
            ? await Promise.all([
                fetchDefaultFlowSnapshot(vendorId),
                clothTypeService.fetchSkippedWorksByType(vendorId, fresh.map((item) => item.clothTypeId))
            ])
            : [null, new Map()];
        for (const item of builtItems) {
            const key = String(item.clothTypeId);
            // eslint-disable-next-line no-param-reassign
            item.flow = kept.has(key) ? kept.get(key) : withoutSkippedWorks(defaultFlow, skippedByType.get(key));
        }
        return builtItems;
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Sets and piece counts
// ---------------------------------------------------------------------------

/**
 * Every measurement set of an order, in screen order:
 * { lineKey, clothTypeId, clothTypeName, subTypeId, subTypeName, setKey,
 *   setNumber, quantity, description, measurements, flow }
 */
const listOrderSets = (order) => {
    try {
        const sets = [];
        (order.items || []).forEach((item) => item.blocks.forEach((block) => block.sets.forEach((set, index) => {
            if (!set.key) return;
            sets.push({
                lineKey: lineKeyOf(item.clothTypeId, block.subTypeId, set.key),
                clothTypeId: item.clothTypeId,
                clothTypeName: item.clothTypeName,
                subTypeId: block.subTypeId || null,
                subTypeName: block.subTypeName || null,
                setKey: set.key,
                setNumber: index + 1,
                quantity: set.quantity,
                description: set.description || null,
                measurements: set.measurements || [],
                flow: item.flow || null
            });
        })));
        return sets;
    } catch (err) {
        throw err;
    }
};

// An order's assignments that hold pieces (everything but cancelled).
const loadHoldingAssignments = async (vendorId, orderId, projection = null) => {
    try {
        return await WorkAssignment.find(
            { vendorId, orderId, workStatus: { $in: HOLDING_WORK_STATUSES } },
            projection || { clothTypeId: 1, subTypeId: 1, setKey: 1, workId: 1, workName: 1, pieces: 1, completedPieces: 1, workStatus: 1 }
        ).lean();
    } catch (err) {
        throw err;
    }
};

/**
 * lineKey -> workId string -> { held, completed, open, workName }
 *   held      - pieces given for this work (done or not)
 *   completed - pieces done / returned
 *   open      - pieces still with a worker
 */
const countPieces = (assignments) => {
    try {
        const counts = new Map();
        assignments.forEach((a) => {
            const lineKey = lineKeyOf(a.clothTypeId, a.subTypeId, a.setKey);
            if (!counts.has(lineKey)) counts.set(lineKey, new Map());
            const byWork = counts.get(lineKey);
            const workKey = String(a.workId);
            if (!byWork.has(workKey)) byWork.set(workKey, { held: 0, completed: 0, open: 0, workName: a.workName });
            const entry = byWork.get(workKey);
            entry.held += a.pieces;
            entry.completed += a.completedPieces || 0;
            if (OPEN_WORK_STATUSES.includes(a.workStatus)) entry.open += a.pieces - (a.completedPieces || 0);
        });
        return counts;
    } catch (err) {
        throw err;
    }
};

// lineKey -> pieces handed to the customer.
const countDelivered = (order) => {
    try {
        const delivered = new Map();
        (order.deliveries || []).forEach((delivery) => delivery.lines.forEach((line) => {
            const key = lineKeyOf(line.clothTypeId, line.subTypeId, line.setKey);
            delivered.set(key, (delivered.get(key) || 0) + line.pieces);
        }));
        return delivered;
    } catch (err) {
        throw err;
    }
};

/**
 * Pieces of a set that are through every work they need: the works of the
 * cloth's flow plus any other work given on the set; a piece is ready when
 * each of those works is done for it (the smallest done count). A set with
 * no work at all has nothing ready.
 */
const readyPiecesOf = (set, byWork) => {
    try {
        const works = new Set((set.flow?.steps || []).map((step) => String(step.workId)));
        (byWork || new Map()).forEach((entry, workKey) => works.add(workKey));
        if (works.size === 0) return 0;
        let ready = set.quantity;
        works.forEach((workKey) => {
            ready = Math.min(ready, byWork?.get(workKey)?.completed || 0);
        });
        return Math.max(ready, 0);
    } catch (err) {
        throw err;
    }
};

/** The order's work stage from its sets, assignments and deliveries. */
const computeStage = (order, counts, hasAssignments) => {
    try {
        if ((order.deliveredQuantity || 0) >= order.totalQuantity) return ORDER_WORK_STAGES.DELIVERED;
        // Deliveries use up ready pieces first, so a set is through when all
        // its pieces are ready, or all are delivered (some sent unfinished).
        const sets = listOrderSets(order);
        const delivered = countDelivered(order);
        const isThrough = (set) => (delivered.get(set.lineKey) || 0) >= set.quantity
            || readyPiecesOf(set, counts.get(set.lineKey)) >= set.quantity;
        if (sets.length > 0 && sets.every(isThrough)) {
            return ORDER_WORK_STAGES.READY;
        }
        if (hasAssignments || (order.deliveredQuantity || 0) > 0) return ORDER_WORK_STAGES.IN_WORK;
        return ORDER_WORK_STAGES.PENDING;
    } catch (err) {
        throw err;
    }
};

/**
 * Pieces of the order that are through: per set, its ready pieces or its
 * delivered pieces, whichever is more (never above the set's quantity).
 */
const computeReadyQuantity = (order, counts) => {
    try {
        const delivered = countDelivered(order);
        return listOrderSets(order).reduce((sum, set) => sum + Math.min(
            set.quantity,
            Math.max(readyPiecesOf(set, counts.get(set.lineKey)), delivered.get(set.lineKey) || 0)
        ), 0);
    } catch (err) {
        throw err;
    }
};

/**
 * Works the order's stage and ready pieces out again and saves them when
 * they changed.
 * @returns {Promise<string|null>} the stage, or null when the order is gone
 */
const refreshOrderStage = async (vendorId, orderId) => {
    try {
        const order = await Order.findOne(
            { _id: orderId, vendorId, status: { $in: LIVE_STATUSES } },
            { items: 1, totalQuantity: 1, deliveredQuantity: 1, workStage: 1, readyQuantity: 1, 'deliveries.lines': 1 }
        ).lean();
        if (!order) return null;
        const assignments = await loadHoldingAssignments(vendorId, orderId);
        const counts = countPieces(assignments);
        const stage = computeStage(order, counts, assignments.length > 0);
        const readyQuantity = computeReadyQuantity(order, counts);
        if (stage !== order.workStage || readyQuantity !== order.readyQuantity) {
            await Order.updateOne({ _id: orderId, vendorId }, { $set: { workStage: stage, readyQuantity } }, { timestamps: false });
        }
        return stage;
    } catch (err) {
        throw err;
    }
};

// "Kurta › Pathani › Measurement 2"
const setLabel = (clothTypeName, subTypeName, setNumber) => {
    try {
        return [clothTypeName, subTypeName, `Measurement ${setNumber}`].filter(Boolean).join(' › ');
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Order edit / delete guards
// ---------------------------------------------------------------------------

/**
 * Whether the edited items (built, keys set) still fit the work given and the
 * pieces delivered: a set with work or deliveries cannot go, and cannot drop
 * below the pieces given for any one work or delivered.
 * @returns {Promise<Object|null>} returnResult refusal, or null when fine
 */
const checkOrderEdit = async (vendorId, order, builtItems) => {
    try {
        const assignments = await loadHoldingAssignments(vendorId, order._id);
        const delivered = countDelivered(order);
        if (assignments.length === 0 && delivered.size === 0) return null;

        const counts = countPieces(assignments);
        const oldSets = new Map(listOrderSets(order).map((set) => [set.lineKey, set]));
        const newSets = new Map(listOrderSets({ items: builtItems }).map((set) => [set.lineKey, set]));
        const keys = new Set([...counts.keys(), ...delivered.keys()]);
        for (const lineKey of keys) {
            const old = oldSets.get(lineKey);
            const label = old ? setLabel(old.clothTypeName, old.subTypeName, old.setNumber) : 'A measurement';
            let needed = delivered.get(lineKey) || 0;
            let reason = needed > 0 ? `${needed} delivered` : '';
            (counts.get(lineKey) || new Map()).forEach((entry) => {
                if (entry.held > needed) {
                    needed = entry.held;
                    reason = `${entry.held} given for ${entry.workName}`;
                }
            });
            if (needed === 0) continue;
            const next = newSets.get(lineKey);
            if (!next) {
                return common.returnResult(false, 409, `${label} has work given or pieces delivered (${reason}). Cancel that work before removing it.`);
            }
            if (next.quantity < needed) {
                return common.returnResult(false, 409, `${label} needs at least ${needed} piece(s) (${reason}). Cancel some of that work first, or keep the quantity.`);
            }
        }
        return null;
    } catch (err) {
        throw err;
    }
};

/**
 * After an order edit: the assignments' copied names and set numbers follow
 * the order, and its stage is worked out again.
 */
const syncAfterOrderEdit = async (vendorId, orderId) => {
    try {
        const order = await Order.findOne(
            { _id: orderId, vendorId },
            { orderNumber: 1, customer: 1, items: 1 }
        ).lean();
        if (!order) return null;
        const exists = await WorkAssignment.exists({ vendorId, orderId });
        if (exists) {
            const operations = listOrderSets(order).map((set) => ({
                updateMany: {
                    filter: { vendorId, orderId, clothTypeId: set.clothTypeId, subTypeId: set.subTypeId, setKey: set.setKey },
                    update: {
                        $set: {
                            orderNumber: order.orderNumber,
                            customerName: order.customer?.name ?? null,
                            customerPhone: order.customer?.phoneNumber ?? null,
                            clothTypeName: set.clothTypeName,
                            subTypeName: set.subTypeName,
                            setNumber: set.setNumber
                        }
                    }
                }
            }));
            if (operations.length > 0) await WorkAssignment.bulkWrite(operations, { ordered: false });
        }
        return await refreshOrderStage(vendorId, orderId);
    } catch (err) {
        throw err;
    }
};

/**
 * Before an order is deleted: refused while pieces are with workers (given
 * out / in progress); work only planned (not handed over) is cancelled.
 * Call inside the order lock.
 * @returns {Promise<Object|null>} returnResult refusal, or null when fine
 */
const checkOrderDelete = async (vendorId, orderId) => {
    try {
        const inHand = await WorkAssignment.countDocuments({ vendorId, orderId, workStatus: WORK_STATUSES.IN_PROGRESS });
        if (inHand > 0) {
            return common.returnResult(false, 409, `${inHand} piece(s) of work on this order are still with workers. Receive them back or cancel that work first.`);
        }
        return null;
    } catch (err) {
        throw err;
    }
};

// Cancels the order's planned (not handed over) work - the order is gone.
const cancelPlannedWork = async (vendorId, orderId, actor, reason) => {
    try {
        const now = new Date();
        await WorkAssignment.updateMany(
            { vendorId, orderId, workStatus: WORK_STATUSES.ASSIGNED },
            {
                $set: {
                    workStatus: WORK_STATUSES.CANCELLED,
                    cancelReason: reason,
                    cancelledAt: now,
                    cancelledBy: actor?._id || null,
                    updatedBy: actor?._id || null
                },
                $push: { history: { action: 'CANCELLED', at: now, by: actor?._id || null, byName: actor?.name || null, note: reason } }
            }
        );
    } catch (err) {
        throw err;
    }
};

export default {
    newSetKey,
    blockKeyOf,
    lineKeyOf,
    assignSetKeys,
    toFlowSnapshot,
    fetchDefaultFlowSnapshot,
    withoutSkippedWorks,
    applyItemFlows,
    listOrderSets,
    loadHoldingAssignments,
    countPieces,
    countDelivered,
    readyPiecesOf,
    computeStage,
    refreshOrderStage,
    setLabel,
    checkOrderEdit,
    syncAfterOrderEdit,
    checkOrderDelete,
    cancelPlannedWork
};
