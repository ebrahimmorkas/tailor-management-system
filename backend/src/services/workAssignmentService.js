import mongoose from 'mongoose';
import Order, { ORDER_WORK_STAGES } from '../models/Order.js';
import FlowMaster from '../models/FlowMaster.js';
import WorkMaster from '../models/WorkMaster.js';
import User from '../models/User.js';
import WorkAssignment, {
    WORK_STATUSES,
    OPEN_WORK_STATUSES,
    HOLDING_WORK_STATUSES,
    WORK_PRIORITY_RANK,
    ASSIGNMENT_HISTORY_MAX,
    ASSIGNMENT_RECEIPTS_MAX
} from '../models/WorkAssignment.js';
import { WORK_LOCATIONS } from '../models/WorkMaster.js';
import { ORDER_DELIVERIES_MAX } from '../models/Order.js';
import orderService from './orderService.js';
import orderProgressService from './orderProgressService.js';
import clothTypeService from './clothTypeService.js';
import { LIVE_STATUSES } from './common/precedenceService.js';
import { DEFAULT_TIMEZONE, todayString, startOfDay, toDayString } from '../utils/zonedDate.js';
import common from '../utils/common.js';

// ---------------------------------------------------------------------------
// Work assignment: after an order is taken, its pieces are given to workers
// work by work (Cutting -> Stitching -> ...), as each cloth's flow suggests,
// then handed to the customer.
//
//   assign   - one work's pieces of one or more measurement sets, split
//              between one or more workers (each must have that work in
//              Users); the pieces are with them right away
//   give     - handed over (in house) / given out (out house): givenDate
//   receive  - pieces done (in house) / returned (out house), a few at a time
//   cancel   - nothing done: cancelled; some done: closed at what was done
//   reassign - the pieces left go to another worker
//   deliver  - pieces handed to the customer (order level)
//
// Every change to one order's work runs under that order's lock (the same
// lock order edits / deletes take), so piece counts can never be overrun by
// two requests at once.
// ---------------------------------------------------------------------------

const TIMEZONE = DEFAULT_TIMEZONE;
const MAX_ORDER_ASSIGNMENTS = 2000;
const FLOW_OPTIONS_LIMIT = 200;
const WORKER_OPTIONS_LIMIT = 500;
const ORDER_NOT_FOUND = 'Order not found.';
const ASSIGNMENT_NOT_FOUND = 'Work assignment not found.';
export const NOT_READY_CODE = 'NOT_READY';

const LIST_PROJECTION = Object.freeze({ history: 0 });
const LIST_SORTS = Object.freeze({
    newest: { createdAt: -1, _id: -1 },
    oldest: { createdAt: 1, _id: 1 },
    dueSoon: { endDate: 1, priorityRank: -1, _id: 1 },
    priority: { priorityRank: -1, endDate: 1, _id: 1 }
});

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const today = () => {
    try {
        return startOfDay(todayString(TIMEZONE), TIMEZONE);
    } catch (err) {
        throw err;
    }
};

// 'YYYY-MM-DD' (validated) -> the start of that day in the vendor's zone.
const toDate = (day) => {
    try {
        return day ? startOfDay(day, TIMEZONE) : null;
    } catch (err) {
        throw err;
    }
};

export const toDay = (date) => {
    try {
        return date ? toDayString(date, TIMEZONE) : null;
    } catch (err) {
        throw err;
    }
};

const escapeRegex = (text) => {
    try {
        return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    } catch (err) {
        throw err;
    }
};

const historyEntry = (action, actor, note = null) => {
    try {
        return { action, at: new Date(), by: actor?._id || null, byName: actor?.name || null, note: note || null };
    } catch (err) {
        throw err;
    }
};

// $push of one history entry, keeping the newest ASSIGNMENT_HISTORY_MAX.
const pushHistory = (entry) => {
    try {
        return { history: { $each: [entry], $slice: -ASSIGNMENT_HISTORY_MAX } };
    } catch (err) {
        throw err;
    }
};

const isValidId = (id) => {
    try {
        return common.validateObjectId(id).valid;
    } catch (err) {
        throw err;
    }
};

// An active user (staff, or the owner) of this vendor who has this work, or null.
const findWorker = async (vendorId, workerId, workId) => {
    try {
        if (!isValidId(workerId)) return null;
        return await User.findOne(
            { _id: workerId, vendorId, status: 'A', workIds: workId },
            { name: 1 }
        ).lean();
    } catch (err) {
        throw err;
    }
};

const findLiveAssignment = async (vendorId, id, projection = null) => {
    try {
        if (!isValidId(id)) return null;
        return await WorkAssignment.findOne({ _id: id, vendorId, status: 'A' }, projection).lean();
    } catch (err) {
        throw err;
    }
};

/**
 * Runs fn(assignment) under the lock of the assignment's order, with the
 * assignment read again inside the lock. filter narrows who may touch it
 * (e.g. My Work: only the worker's own in-house work).
 */
const withAssignment = async (vendorId, id, filter, fn) => {
    try {
        const first = await findLiveAssignment(vendorId, id, { orderId: 1 });
        if (!first) return common.returnResult(false, 404, ASSIGNMENT_NOT_FOUND);
        return await orderService.withOrderLock(vendorId, first.orderId, async () => {
            try {
                const assignment = await WorkAssignment.findOne({ _id: id, vendorId, status: 'A', ...filter }).lean();
                if (!assignment) return common.returnResult(false, 404, ASSIGNMENT_NOT_FOUND);
                const result = await fn(assignment);
                if (result?.isSuccess) await orderProgressService.refreshOrderStage(vendorId, assignment.orderId);
                return result;
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

const notOpenResult = (assignment) => {
    try {
        const label = assignment.workStatus === WORK_STATUSES.COMPLETED ? 'already completed' : 'cancelled';
        return common.returnResult(false, 409, `This work is ${label}, so it cannot be changed.`);
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Options: flows, works, workers
// ---------------------------------------------------------------------------

// Active flows with their steps linked to live works, for the cloth's flow
// picker: [{ _id, name, isDefault, steps: [{ workId, name }] }].
const fetchFlowOptions = async (vendorId) => {
    try {
        const flows = await FlowMaster.find({ vendorId, status: 'A' }, { name: 1, isDefault: 1, steps: 1 })
            .sort({ precedence: 1 })
            .limit(FLOW_OPTIONS_LIMIT)
            .lean();
        const options = [];
        for (const flow of flows) {
            const snapshot = await orderProgressService.toFlowSnapshot(vendorId, flow);
            if (snapshot) options.push({ _id: flow._id, name: flow.name, isDefault: !!flow.isDefault, steps: snapshot.steps });
        }
        return options;
    } catch (err) {
        throw err;
    }
};

// The vendor's live works in its order: [{ _id, name, workLocation, status }].
const fetchWorkOptions = async (vendorId) => {
    try {
        return await WorkMaster.find({ vendorId, status: { $in: LIVE_STATUSES } }, { name: 1, workLocation: 1, status: 1 })
            .sort({ precedence: 1 })
            .lean();
    } catch (err) {
        throw err;
    }
};

/**
 * Active users (staff, and the owner if given it) who have this work, with what they hold right now (open
 * assignments and pieces left), least busy first.
 */
const fetchWorkers = async (vendorId, workId) => {
    try {
        const work = await WorkMaster.findOne({ _id: workId, vendorId, status: { $in: LIVE_STATUSES } }, { name: 1, workLocation: 1, status: 1 }).lean();
        if (!work) return common.returnResult(false, 404, 'Work not found.');
        const users = await User.find({ vendorId, status: 'A', workIds: work._id }, { name: 1 })
            .sort({ name: 1 })
            .limit(WORKER_OPTIONS_LIMIT)
            .lean();
        const load = users.length === 0 ? [] : await WorkAssignment.aggregate([
            { $match: { vendorId: new mongoose.Types.ObjectId(String(vendorId)), workerId: { $in: users.map((u) => u._id) }, workStatus: { $in: OPEN_WORK_STATUSES } } },
            { $group: { _id: '$workerId', openAssignments: { $sum: 1 }, openPieces: { $sum: { $subtract: ['$pieces', '$completedPieces'] } } } }
        ]);
        const loadById = new Map(load.map((entry) => [String(entry._id), entry]));
        const workers = users.map((user) => ({
            _id: user._id,
            name: user.name,
            openAssignments: loadById.get(String(user._id))?.openAssignments || 0,
            openPieces: loadById.get(String(user._id))?.openPieces || 0
        })).sort((a, b) => a.openPieces - b.openPieces || a.name.localeCompare(b.name));
        return common.returnResult(true, 200, 'Workers fetched successfully', { work, workers });
    } catch (err) {
        throw err;
    }
};

// Filters of the assignments list: the vendor's works and every user
// who has any work.
const fetchFilterOptions = async (vendorId) => {
    try {
        const [works, workers] = await Promise.all([
            fetchWorkOptions(vendorId),
            User.find({ vendorId, status: { $in: LIVE_STATUSES }, 'workIds.0': { $exists: true } }, { name: 1, status: 1 })
                .sort({ name: 1 })
                .limit(WORKER_OPTIONS_LIMIT)
                .lean()
        ]);
        return common.returnResult(true, 200, 'Filter options fetched successfully', { works, workers });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// One order's work screen
// ---------------------------------------------------------------------------

/**
 * Everything the order's work screen shows: the order's sets with their
 * piece counts per work, ready / delivered pieces, the cloth flows, every
 * assignment (newest last), the deliveries, and the flows / works to pick.
 */
const fetchOrderWork = async (vendorId, orderId) => {
    try {
        const order = await orderService.findLiveOrder(vendorId, orderId, {
            orderNumber: 1, orderDate: 1, deliveryDate: 1, customer: 1, items: 1, totalQuantity: 1, status: 1, workStage: 1, deliveredQuantity: 1, deliveries: 1, deliveredAt: 1
        });
        if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);

        const [assignments, flows, works, skippedByType] = await Promise.all([
            WorkAssignment.find({ vendorId, orderId: order._id }, { history: 0 })
                .sort({ createdAt: 1, _id: 1 })
                .limit(MAX_ORDER_ASSIGNMENTS)
                .lean(),
            fetchFlowOptions(vendorId),
            fetchWorkOptions(vendorId),
            clothTypeService.fetchSkippedWorksByType(vendorId, order.items.map((item) => item.clothTypeId))
        ]);
        const holding = assignments.filter((a) => a.workStatus !== WORK_STATUSES.CANCELLED);
        const counts = orderProgressService.countPieces(holding);
        const delivered = orderProgressService.countDelivered(order);

        const sets = orderProgressService.listOrderSets(order).map((set) => {
            const byWork = counts.get(set.lineKey) || new Map();
            return {
                ...set,
                readyPieces: orderProgressService.readyPiecesOf(set, byWork),
                deliveredPieces: delivered.get(set.lineKey) || 0,
                works: [...byWork.entries()].map(([workId, entry]) => ({ workId, ...entry }))
            };
        });
        return common.returnResult(true, 200, 'Order work fetched successfully', { order, sets, assignments, flows, works, skippedByType });
    } catch (err) {
        throw err;
    }
};

/**
 * Changes the flow one cloth of the order follows (null = no flow). Work
 * already given stays as it is.
 */
const setItemFlow = async (vendorId, orderId, { clothTypeId, flowId }, actor) => {
    try {
        return await orderService.withOrderLock(vendorId, orderId, async () => {
            try {
                const order = await orderService.findLiveOrder(vendorId, orderId, { items: 1 });
                if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);
                const item = order.items.find((i) => String(i.clothTypeId) === String(clothTypeId));
                if (!item) return common.returnResult(false, 404, 'This cloth is not on the order any more. Reload the page.');

                let snapshot = null;
                if (flowId) {
                    const [flow, skippedByType] = await Promise.all([
                        FlowMaster.findOne({ _id: flowId, vendorId, status: 'A' }, { name: 1, steps: 1 }).lean(),
                        clothTypeService.fetchSkippedWorksByType(vendorId, [item.clothTypeId])
                    ]);
                    if (!flow) return common.returnResult(false, 404, 'This flow is no longer active. Pick another one.');
                    const full = await orderProgressService.toFlowSnapshot(vendorId, flow);
                    if (!full) return common.returnResult(false, 400, `"${flow.name}" has no steps linked to works. Fix it in Flow Master first.`);
                    // Less the works this cloth does not need.
                    snapshot = orderProgressService.withoutSkippedWorks(full, skippedByType.get(String(item.clothTypeId)));
                    if (!snapshot) {
                        return common.returnResult(false, 400, `Every step of "${flow.name}" is marked "not needed" for ${item.clothTypeName} in Types of Clothes. Pick another flow.`);
                    }
                }
                await Order.updateOne(
                    { _id: order._id, vendorId },
                    { $set: { 'items.$[item].flow': snapshot, updatedBy: actor._id || null } },
                    { arrayFilters: [{ 'item.clothTypeId': item.clothTypeId }] }
                );
                await orderProgressService.refreshOrderStage(vendorId, order._id);
                const message = snapshot ? `${item.clothTypeName} now follows "${snapshot.name}".` : `${item.clothTypeName} now has no flow.`;
                return common.returnResult(true, 200, message);
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Assign
// ---------------------------------------------------------------------------

/**
 * Pieces of a set the flow says are not ready for `workId` yet: the works
 * before it in the cloth's flow, each with how many pieces it has done.
 * [] when the work is first, not in the flow, or there is no flow.
 */
const flowShortfall = (set, workId, byWork, piecesAfter) => {
    try {
        const steps = set.flow?.steps || [];
        const index = steps.findIndex((step) => String(step.workId) === String(workId));
        if (index <= 0) return [];
        return steps.slice(0, index)
            .map((step) => ({ name: step.name, done: byWork?.get(String(step.workId))?.completed || 0 }))
            .filter((step) => step.done < piecesAfter);
    } catch (err) {
        throw err;
    }
};

/**
 * Moving pieces on from an Out House work means they came back: takes
 * `count` pieces of the set as returned today from its open assignments of
 * that work, those due back first. Call inside the order lock.
 * @returns {Promise<number>} pieces taken as returned
 */
const returnOutHousePieces = async (vendorId, set, fromWork, count, nextWorkName, actor) => {
    try {
        const open = await WorkAssignment.find({
            vendorId,
            orderId: set.orderId,
            clothTypeId: set.clothTypeId,
            subTypeId: set.subTypeId,
            setKey: set.setKey,
            workId: fromWork._id,
            status: 'A',
            workStatus: { $in: OPEN_WORK_STATUSES }
        }, { history: 0 }).lean();
        // Due back soonest first; no due date last.
        open.sort((a, b) => (a.endDate ? a.endDate.getTime() : Infinity) - (b.endDate ? b.endDate.getTime() : Infinity)
            || (a.givenDate?.getTime() || 0) - (b.givenDate?.getTime() || 0));
        const received = today();
        let left = count;
        for (const assignment of open) {
            if (left <= 0) break;
            if (assignment.receipts.length >= ASSIGNMENT_RECEIPTS_MAX) continue;
            const take = Math.min(left, assignment.pieces - assignment.completedPieces);
            if (take < 1) continue;
            const { filter, update } = receiptChanges(assignment, take, received, `Moved on to ${nextWorkName}`, actor);
            const updated = await WorkAssignment.updateOne({ ...filter, vendorId }, update);
            if (updated.modifiedCount > 0) left -= take;
        }
        return count - left;
    } catch (err) {
        throw err;
    }
};

/**
 * Gives one work's pieces of an order to one or more workers in one go:
 * each share is a worker, their pieces of each measurement set and their own
 * priority and dates. The pieces are with a worker from their givenDate
 * (default today). The cloth's flow only suggests the order - work given early is noted in its history,
 * never refused.
 * @param {Object} data - validated assignWorkSchema, ids decoded
 */
const assignWork = async (vendorId, orderId, data, actor) => {
    try {
        const { workId, fromWorkId, shares } = data;
        return await orderService.withOrderLock(vendorId, orderId, async () => {
            try {
                const order = await orderService.findLiveOrder(vendorId, orderId, { orderNumber: 1, orderDate: 1, customer: 1, items: 1, status: 1 });
                if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);
                if (order.status !== 'A') return common.returnResult(false, 409, 'This order is inactive. Activate it before giving work.');

                const work = await WorkMaster.findOne({ _id: workId, vendorId, status: 'A' }, { name: 1, workLocation: 1 }).lean();
                if (!work) return common.returnResult(false, 404, 'This work is no longer active. Pick another work.');
                const workers = await User.find(
                    { _id: { $in: shares.map((s) => s.workerId) }, vendorId, status: 'A', workIds: work._id },
                    { name: 1 }
                ).lean();
                const workerById = new Map(workers.map((w) => [String(w._id), w]));
                if (workerById.size !== shares.length) {
                    return common.returnResult(false, 404, `A worker picked is no longer active or no longer does ${work.name}. Reload and pick again.`);
                }

                // Each worker's own priority and dates.
                const planByWorker = new Map();
                const startOfToday = today();
                const orderDay = startOfDay(toDay(order.orderDate), TIMEZONE);
                for (const entry of shares) {
                    const { name } = workerById.get(String(entry.workerId));
                    const given = toDate(entry.givenDate) || startOfToday;
                    if (given > startOfToday) return common.returnResult(false, 400, `${name}: the given date cannot be in the future.`);
                    if (given < orderDay) return common.returnResult(false, 400, `${name}: the given date cannot be before the order date.`);
                    planByWorker.set(String(entry.workerId), {
                        priority: entry.priority,
                        priorityRank: WORK_PRIORITY_RANK[entry.priority],
                        startDate: toDate(entry.startDate),
                        endDate: toDate(entry.endDate),
                        givenDate: given
                    });
                }

                const setsByLine = new Map(orderProgressService.listOrderSets(order).map((set) => [set.lineKey, set]));
                // A work a cloth skips (Types of Clothes) is never given for it.
                const lines = shares.flatMap((entry) => entry.lines);
                const skippedByType = await clothTypeService.fetchSkippedWorksByType(vendorId, lines.map((line) => line.clothTypeId));
                const skippedLine = lines.find((line) => skippedByType.get(String(line.clothTypeId))?.has(String(work._id)));
                if (skippedLine) {
                    const skippedItem = order.items.find((i) => String(i.clothTypeId) === String(skippedLine.clothTypeId));
                    return common.returnResult(false, 400, `${work.name} is marked "not needed" for ${skippedItem?.clothTypeName || 'this cloth'} in Types of Clothes, so it cannot be given.`);
                }
                const counts = orderProgressService.countPieces(await orderProgressService.loadHoldingAssignments(vendorId, order._id));
                // Pieces asked per set across every worker, checked against what is left.
                const askedByLine = new Map();
                const picked = [];
                for (const entry of shares) {
                    const worker = workerById.get(String(entry.workerId));
                    for (const line of entry.lines) {
                        const set = setsByLine.get(orderProgressService.lineKeyOf(line.clothTypeId, line.subTypeId, line.setKey));
                        if (!set) return common.returnResult(false, 409, 'A measurement picked is no longer on the order. Reload the page.');
                        askedByLine.set(set.lineKey, (askedByLine.get(set.lineKey) || 0) + line.pieces);
                        picked.push({ set, worker, pieces: line.pieces });
                    }
                }
                const earlyNotes = new Map();
                for (const [lineKey, asked] of askedByLine) {
                    const set = setsByLine.get(lineKey);
                    const byWork = counts.get(lineKey);
                    const held = byWork?.get(String(work._id))?.held || 0;
                    const left = set.quantity - held;
                    if (asked > left) {
                        const label = orderProgressService.setLabel(set.clothTypeName, set.subTypeName, set.setNumber);
                        return common.returnResult(false, 409, left > 0
                            ? `${label}: only ${left} piece(s) are left to give for ${work.name}, but ${asked} were entered.`
                            : `${label}: every piece is already given for ${work.name}.`);
                    }
                    if (flowShortfall(set, work._id, byWork, held + asked).length > 0) earlyNotes.set(lineKey, ' (before earlier steps were done)');
                }

                // From an Out House work: what is moved on beyond what came
                // back is taken as returned now.
                if (fromWorkId) {
                    const fromWork = await WorkMaster.findOne({ _id: fromWorkId, vendorId }, { name: 1, workLocation: 1 }).lean();
                    if (fromWork?.workLocation === WORK_LOCATIONS.OUT_HOUSE) {
                        for (const [lineKey, asked] of askedByLine) {
                            const byWork = counts.get(lineKey);
                            const done = byWork?.get(String(fromWork._id))?.completed || 0;
                            const held = byWork?.get(String(work._id))?.held || 0;
                            const missing = held + asked - done;
                            if (missing > 0) {
                                await returnOutHousePieces(vendorId, { ...setsByLine.get(lineKey), orderId: order._id }, fromWork, missing, work.name, actor);
                            }
                        }
                    }
                }

                const now = new Date();
                const docs = picked.map(({ set, worker, pieces }) => ({
                    ...planByWorker.get(String(worker._id)),
                    vendorId,
                    orderId: order._id,
                    orderNumber: order.orderNumber,
                    customerName: order.customer?.name ?? null,
                    customerPhone: order.customer?.phoneNumber ?? null,
                    clothTypeId: set.clothTypeId,
                    clothTypeName: set.clothTypeName,
                    subTypeId: set.subTypeId,
                    subTypeName: set.subTypeName,
                    setKey: set.setKey,
                    setNumber: set.setNumber,
                    workId: work._id,
                    workName: work.name,
                    workLocation: work.workLocation,
                    workerId: worker._id,
                    workerName: worker.name,
                    pieces,
                    completedPieces: 0,
                    workStatus: WORK_STATUSES.IN_PROGRESS,
                    history: [
                        historyEntry('ASSIGNED', actor, `${pieces} piece(s) to ${worker.name}${earlyNotes.get(set.lineKey) || ''}`),
                        historyEntry('GIVEN', actor, `Given on ${toDay(planByWorker.get(String(worker._id)).givenDate)}`)
                    ],
                    status: 'A',
                    createdBy: actor._id || null,
                    activeMarkedBy: actor._id || null,
                    activeMarkedDate: now
                }));
                const created = await WorkAssignment.insertMany(docs);
                await orderProgressService.refreshOrderStage(vendorId, order._id);
                const perWorker = shares.map((entry) => {
                    const total = entry.lines.reduce((sum, l) => sum + l.pieces, 0);
                    return `${workerById.get(String(entry.workerId)).name} ${total} pc${total === 1 ? '' : 's'}`;
                });
                return common.returnResult(true, 201, `${work.name} given: ${perWorker.join(', ')}.`, {
                    assignmentIds: created.map((doc) => doc._id)
                });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// The assignments list / one assignment
// ---------------------------------------------------------------------------

/**
 * @param {Object} query - validated listAssignmentsQuerySchema, ids decoded
 */
const fetchAssignments = async (vendorId, query) => {
    try {
        const { page, limit, search, workStatus, workId, workerId, workLocation, priority, overdue, sortBy, orderId } = query;
        const filter = {};
        if (workStatus === 'open') filter.workStatus = { $in: OPEN_WORK_STATUSES };
        else if (workStatus !== 'all') filter.workStatus = workStatus;
        if (workId) filter.workId = workId;
        if (workerId) filter.workerId = workerId;
        if (orderId) filter.orderId = orderId;
        if (workLocation !== 'all') filter.workLocation = workLocation;
        if (priority !== 'all') filter.priority = priority;
        if (overdue) {
            filter.workStatus = { $in: OPEN_WORK_STATUSES };
            filter.endDate = { $lt: today() };
        }
        if (search) {
            const pattern = escapeRegex(search);
            filter.$or = [
                { orderNumber: { $regex: `^${pattern.toUpperCase()}` } },
                { customerName: { $regex: pattern, $options: 'i' } },
                { customerPhone: { $regex: pattern } },
                { workerName: { $regex: pattern, $options: 'i' } },
                { clothTypeName: { $regex: pattern, $options: 'i' } }
            ];
        }
        const result = await common.getDocuments(WorkAssignment, vendorId, filter, {
            status: 'A',
            sort: LIST_SORTS[sortBy] || LIST_SORTS.newest,
            select: LIST_PROJECTION,
            page,
            limit
        });
        if (!result.isSuccess) return result;
        const { documents, total } = result.meta;
        return common.returnResult(true, 200, 'Work assignments fetched successfully', {
            assignments: documents,
            pagination: {
                total,
                page: result.meta.page,
                limit: result.meta.limit,
                totalPages: Math.max(Math.ceil(total / result.meta.limit), 1)
            }
        });
    } catch (err) {
        throw err;
    }
};

const fetchAssignmentById = async (vendorId, id) => {
    try {
        const assignment = await findLiveAssignment(vendorId, id);
        if (!assignment) return common.returnResult(false, 404, ASSIGNMENT_NOT_FOUND);
        return common.returnResult(true, 200, 'Work assignment fetched successfully', { assignment });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Changing one assignment
// ---------------------------------------------------------------------------

/**
 * Pieces, priority and dates of open work. Pieces cannot go
 * below what is done, nor above what the set has left for this work.
 */
const updateAssignment = async (vendorId, id, data, actor) => {
    try {
        return await withAssignment(vendorId, id, {}, async (assignment) => {
            try {
                if (!OPEN_WORK_STATUSES.includes(assignment.workStatus)) return notOpenResult(assignment);
                const { pieces, priority, startDate, endDate } = data;
                if (pieces < Math.max(assignment.completedPieces, 1)) {
                    return common.returnResult(false, 400, `${assignment.completedPieces} piece(s) are already done, so pieces cannot be fewer.`);
                }
                if (pieces > assignment.pieces) {
                    const order = await orderService.findLiveOrder(vendorId, assignment.orderId, { items: 1 });
                    if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);
                    const set = orderProgressService.listOrderSets(order).find((s) => s.setKey === assignment.setKey
                        && String(s.clothTypeId) === String(assignment.clothTypeId));
                    if (!set) return common.returnResult(false, 409, 'This measurement is no longer on the order.');
                    const counts = orderProgressService.countPieces(await orderProgressService.loadHoldingAssignments(vendorId, assignment.orderId));
                    const held = counts.get(set.lineKey)?.get(String(assignment.workId))?.held || 0;
                    const left = set.quantity - held + assignment.pieces;
                    if (pieces > left) return common.returnResult(false, 409, `Only ${left} piece(s) can be given for ${assignment.workName} on this measurement.`);
                }

                const done = pieces === assignment.completedPieces;
                const set = {
                    pieces,
                    priority,
                    priorityRank: WORK_PRIORITY_RANK[priority],
                    startDate: toDate(startDate),
                    endDate: toDate(endDate),
                    updatedBy: actor._id || null
                };
                if (done) {
                    set.workStatus = WORK_STATUSES.COMPLETED;
                    set.completedDate = assignment.receipts.at(-1)?.date || today();
                }
                await WorkAssignment.updateOne(
                    { _id: assignment._id, vendorId },
                    { $set: set, $push: pushHistory(historyEntry('UPDATED', actor, pieces !== assignment.pieces ? `Pieces ${assignment.pieces} → ${pieces}` : null)) }
                );
                return common.returnResult(true, 200, done ? 'Work updated - every piece is now done.' : 'Work updated.');
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

const giveChanges = (assignment, givenDay, actor) => {
    try {
        const given = toDate(givenDay) || today();
        if (given > today()) return { result: common.returnResult(false, 400, 'The given date cannot be in the future.') };
        const label = assignment.workLocation === WORK_LOCATIONS.OUT_HOUSE ? 'Given out' : 'Handed over';
        return {
            given,
            update: {
                $set: { workStatus: WORK_STATUSES.IN_PROGRESS, givenDate: given, updatedBy: actor._id || null },
                $push: pushHistory(historyEntry('GIVEN', actor, `${label} on ${toDay(given)}`))
            }
        };
    } catch (err) {
        throw err;
    }
};

// Handed over (in house) / given out (out house) on `date` (default today).
const giveAssignment = async (vendorId, id, { date }, actor, filter = {}) => {
    try {
        return await withAssignment(vendorId, id, filter, async (assignment) => {
            try {
                if (assignment.workStatus !== WORK_STATUSES.ASSIGNED) {
                    return assignment.workStatus === WORK_STATUSES.IN_PROGRESS
                        ? common.returnResult(false, 409, 'This work has already been handed over.')
                        : notOpenResult(assignment);
                }
                const change = giveChanges(assignment, date, actor);
                if (change.result) return change.result;
                await WorkAssignment.updateOne({ _id: assignment._id, vendorId, workStatus: WORK_STATUSES.ASSIGNED }, change.update);
                return common.returnResult(true, 200, assignment.workLocation === WORK_LOCATIONS.OUT_HOUSE
                    ? `Given out to ${assignment.workerName}.`
                    : `Handed over to ${assignment.workerName}.`);
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * The update that records `count` pieces done / returned on `received` for
 * an open assignment (checked by the caller), guarded on its completedPieces.
 */
const receiptChanges = (assignment, count, received, note, actor) => {
    try {
        const outHouse = assignment.workLocation === WORK_LOCATIONS.OUT_HOUSE;
        const givenDate = assignment.givenDate || received;
        const completed = assignment.completedPieces + count;
        const finished = completed === assignment.pieces;
        const set = { completedPieces: completed, givenDate, updatedBy: actor._id || null };
        set.workStatus = finished ? WORK_STATUSES.COMPLETED : WORK_STATUSES.IN_PROGRESS;
        if (finished) set.completedDate = received;
        const entries = [];
        if (!assignment.givenDate) entries.push(historyEntry('GIVEN', actor, `${outHouse ? 'Given out' : 'Handed over'} on ${toDay(givenDate)}`));
        entries.push(historyEntry('RECEIVED', actor, `${count} piece(s) ${outHouse ? 'returned' : 'done'} on ${toDay(received)}${note ? ` - ${note}` : ''}`));
        if (finished) entries.push(historyEntry('COMPLETED', actor));
        return {
            finished,
            completed,
            filter: { _id: assignment._id, completedPieces: assignment.completedPieces },
            update: {
                $set: set,
                $push: {
                    receipts: { pieces: count, date: received, note: note || null, recordedBy: actor._id || null, recordedByName: actor.name || null, recordedAt: new Date() },
                    history: { $each: entries, $slice: -ASSIGNMENT_HISTORY_MAX }
                }
            }
        };
    } catch (err) {
        throw err;
    }
};

/**
 * Pieces done (in house) / returned (out house) on `date`. Work not handed
 * over yet is handed over the same day. Every piece back = COMPLETED.
 */
const receiveAssignment = async (vendorId, id, { pieces, date, note }, actor, filter = {}) => {
    try {
        return await withAssignment(vendorId, id, filter, async (assignment) => {
            try {
                if (!OPEN_WORK_STATUSES.includes(assignment.workStatus)) return notOpenResult(assignment);
                const left = assignment.pieces - assignment.completedPieces;
                const count = pieces ?? left;
                if (count < 1 || count > left) return common.returnResult(false, 400, `Only ${left} piece(s) are left on this work.`);
                if (assignment.receipts.length >= ASSIGNMENT_RECEIPTS_MAX) {
                    return common.returnResult(false, 409, 'This work has too many receipts. Receive the rest in one go.');
                }
                const received = toDate(date) || today();
                if (received > today()) return common.returnResult(false, 400, 'The date cannot be in the future.');
                const givenDate = assignment.givenDate || received;
                if (received < givenDate) return common.returnResult(false, 400, `The date cannot be before the work was given (${toDay(givenDate)}).`);

                const outHouse = assignment.workLocation === WORK_LOCATIONS.OUT_HOUSE;
                const { finished, completed, filter: guard, update } = receiptChanges(assignment, count, received, note, actor);
                const updated = await WorkAssignment.updateOne({ ...guard, vendorId }, update);
                if (updated.modifiedCount === 0) return common.returnResult(false, 409, 'This work just changed. Reload and try again.');
                const verb = outHouse ? 'returned' : 'done';
                return common.returnResult(true, 200, finished
                    ? `All ${assignment.pieces} piece(s) ${verb} - work completed.`
                    : `${count} piece(s) ${verb}; ${assignment.pieces - completed} still with ${assignment.workerName}.`);
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Takes back the last receipt (entered by mistake).
const undoReceipt = async (vendorId, id, actor) => {
    try {
        return await withAssignment(vendorId, id, {}, async (assignment) => {
            try {
                if (assignment.workStatus === WORK_STATUSES.CANCELLED) return notOpenResult(assignment);
                const last = assignment.receipts.at(-1);
                if (!last) return common.returnResult(false, 400, 'Nothing has been received on this work yet.');
                const completed = assignment.completedPieces - last.pieces;
                const updated = await WorkAssignment.updateOne(
                    { _id: assignment._id, vendorId, completedPieces: assignment.completedPieces },
                    {
                        $set: {
                            completedPieces: completed,
                            workStatus: WORK_STATUSES.IN_PROGRESS,
                            completedDate: null,
                            updatedBy: actor._id || null
                        },
                        $pop: { receipts: 1 },
                        $push: pushHistory(historyEntry('RECEIPT_UNDONE', actor, `${last.pieces} piece(s) of ${toDay(last.date)} taken back`))
                    }
                );
                if (updated.modifiedCount === 0) return common.returnResult(false, 409, 'This work just changed. Reload and try again.');
                return common.returnResult(true, 200, `Last receipt of ${last.pieces} piece(s) undone.`);
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// The $set that closes open work: cancelled when nothing is done, else
// completed at what was done (the rest are free to give again).
const closeChanges = (assignment, actor, action, note) => {
    try {
        const now = new Date();
        if (assignment.completedPieces === 0) {
            return {
                $set: {
                    workStatus: WORK_STATUSES.CANCELLED,
                    cancelReason: note || null,
                    cancelledAt: now,
                    cancelledBy: actor._id || null,
                    updatedBy: actor._id || null
                },
                $push: pushHistory(historyEntry(action, actor, note))
            };
        }
        return {
            $set: {
                workStatus: WORK_STATUSES.COMPLETED,
                pieces: assignment.completedPieces,
                completedDate: assignment.receipts.at(-1)?.date || today(),
                cancelReason: note || null,
                updatedBy: actor._id || null
            },
            $push: pushHistory(historyEntry(action === 'CANCELLED' ? 'CLOSED' : action, actor,
                `Closed at ${assignment.completedPieces} of ${assignment.pieces} piece(s)${note ? ` - ${note}` : ''}`))
        };
    } catch (err) {
        throw err;
    }
};

const cancelAssignment = async (vendorId, id, { reason }, actor) => {
    try {
        return await withAssignment(vendorId, id, {}, async (assignment) => {
            try {
                if (!OPEN_WORK_STATUSES.includes(assignment.workStatus)) return notOpenResult(assignment);
                await WorkAssignment.updateOne({ _id: assignment._id, vendorId }, closeChanges(assignment, actor, 'CANCELLED', reason));
                return common.returnResult(true, 200, assignment.completedPieces === 0
                    ? 'Work cancelled.'
                    : `Work closed at the ${assignment.completedPieces} piece(s) done; the rest can be given again.`);
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

/**
 * The pieces left go to another worker (with the same work): this one is
 * closed, a new one opens with the same details, not yet handed over.
 */
const reassignAssignment = async (vendorId, id, { workerId, note }, actor) => {
    try {
        return await withAssignment(vendorId, id, {}, async (assignment) => {
            try {
                if (!OPEN_WORK_STATUSES.includes(assignment.workStatus)) return notOpenResult(assignment);
                if (String(assignment.workerId) === String(workerId)) return common.returnResult(false, 400, 'Pick a different worker.');
                const worker = await findWorker(vendorId, workerId, assignment.workId);
                if (!worker) return common.returnResult(false, 404, `This worker is no longer active or no longer does ${assignment.workName}. Pick another worker.`);

                const left = assignment.pieces - assignment.completedPieces;
                const now = new Date();
                const newId = new mongoose.Types.ObjectId();
                await WorkAssignment.create({
                    _id: newId,
                    vendorId,
                    orderId: assignment.orderId,
                    orderNumber: assignment.orderNumber,
                    customerName: assignment.customerName,
                    customerPhone: assignment.customerPhone ?? null,
                    clothTypeId: assignment.clothTypeId,
                    clothTypeName: assignment.clothTypeName,
                    subTypeId: assignment.subTypeId,
                    subTypeName: assignment.subTypeName,
                    setKey: assignment.setKey,
                    setNumber: assignment.setNumber,
                    workId: assignment.workId,
                    workName: assignment.workName,
                    workLocation: assignment.workLocation,
                    workerId: worker._id,
                    workerName: worker.name,
                    pieces: left,
                    completedPieces: 0,
                    priority: assignment.priority,
                    priorityRank: assignment.priorityRank,
                    startDate: assignment.startDate,
                    endDate: assignment.endDate,
                    instructions: assignment.instructions,
                    workStatus: WORK_STATUSES.ASSIGNED,
                    reassignedFromId: assignment._id,
                    history: [historyEntry('REASSIGNED_FROM', actor, `${left} piece(s) from ${assignment.workerName}${note ? ` - ${note}` : ''}`)],
                    status: 'A',
                    createdBy: actor._id || null,
                    activeMarkedBy: actor._id || null,
                    activeMarkedDate: now
                });
                const close = closeChanges(assignment, actor, 'REASSIGNED_TO', `${left} piece(s) to ${worker.name}${note ? ` - ${note}` : ''}`);
                close.$set.reassignedToId = newId;
                await WorkAssignment.updateOne({ _id: assignment._id, vendorId }, close);
                return common.returnResult(true, 200, `${left} piece(s) reassigned to ${worker.name}.`, { assignmentId: newId });
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Delivery to the customer
// ---------------------------------------------------------------------------

/**
 * Pieces handed to the customer. Refused for pieces still with a worker;
 * pieces not through every work need confirmNotReady (409 NOT_READY first).
 * @param {Object} data - validated deliverOrderSchema, ids decoded
 */
const deliverOrder = async (vendorId, orderId, { date, note, lines, confirmNotReady }, actor) => {
    try {
        return await orderService.withOrderLock(vendorId, orderId, async () => {
            try {
                const order = await orderService.findLiveOrder(vendorId, orderId, {
                    orderDate: 1, items: 1, totalQuantity: 1, deliveredQuantity: 1, deliveries: 1, status: 1
                });
                if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);
                if ((order.deliveries || []).length >= ORDER_DELIVERIES_MAX) {
                    return common.returnResult(false, 409, 'This order has too many deliveries recorded.');
                }
                const deliveredOn = toDate(date) || today();
                if (deliveredOn > today()) return common.returnResult(false, 400, 'The delivery date cannot be in the future.');
                if (deliveredOn < startOfDay(toDay(order.orderDate), TIMEZONE)) return common.returnResult(false, 400, 'The delivery date cannot be before the order date.');

                const setsByLine = new Map(orderProgressService.listOrderSets(order).map((set) => [set.lineKey, set]));
                const counts = orderProgressService.countPieces(await orderProgressService.loadHoldingAssignments(vendorId, order._id));
                const delivered = orderProgressService.countDelivered(order);
                const warnings = [];
                const saved = [];
                let total = 0;
                for (const line of lines) {
                    const set = setsByLine.get(orderProgressService.lineKeyOf(line.clothTypeId, line.subTypeId, line.setKey));
                    if (!set) return common.returnResult(false, 409, 'A measurement picked is no longer on the order. Reload the page.');
                    const label = orderProgressService.setLabel(set.clothTypeName, set.subTypeName, set.setNumber);
                    const byWork = counts.get(set.lineKey) || new Map();
                    const already = delivered.get(set.lineKey) || 0;
                    let withWorkers = 0;
                    byWork.forEach((entry) => { withWorkers = Math.max(withWorkers, entry.open); });
                    const canGo = set.quantity - already - withWorkers;
                    if (line.pieces > canGo) {
                        return common.returnResult(false, 409, canGo > 0
                            ? `${label}: only ${canGo} piece(s) can be delivered${withWorkers ? ` (${withWorkers} still with workers)` : ''}.`
                            : `${label}: no piece can be delivered${withWorkers ? ` - ${withWorkers} still with workers` : ' - every piece is delivered'}.`);
                    }
                    const ready = orderProgressService.readyPiecesOf(set, byWork);
                    if (already + line.pieces > ready) {
                        warnings.push({ field: 'notReady', message: `${label}: ${Math.max(ready - already, 0)} of ${line.pieces} piece(s) are through all their work.` });
                    }
                    saved.push({ clothTypeId: set.clothTypeId, subTypeId: set.subTypeId, setKey: set.setKey, pieces: line.pieces });
                    total += line.pieces;
                }
                if (warnings.length > 0 && !confirmNotReady) {
                    return common.returnResult(false, 409, 'Some pieces have not finished their work. Deliver anyway?', { code: NOT_READY_CODE, warnings });
                }

                const deliveredQuantity = (order.deliveredQuantity || 0) + total;
                const updated = await Order.updateOne(
                    { _id: order._id, vendorId, deliveredQuantity: order.deliveredQuantity || 0 },
                    {
                        $set: {
                            deliveredQuantity,
                            deliveredAt: deliveredQuantity >= order.totalQuantity ? deliveredOn : null,
                            updatedBy: actor._id || null
                        },
                        $push: {
                            deliveries: {
                                date: deliveredOn,
                                pieces: total,
                                note: note || null,
                                lines: saved,
                                recordedBy: actor._id || null,
                                recordedByName: actor.name || null,
                                recordedAt: new Date()
                            }
                        }
                    }
                );
                if (updated.modifiedCount === 0) return common.returnResult(false, 409, 'This order just changed. Reload and try again.');
                const stage = await orderProgressService.refreshOrderStage(vendorId, order._id);
                return common.returnResult(true, 200, stage === ORDER_WORK_STAGES.DELIVERED
                    ? `${total} piece(s) delivered - the whole order is delivered.`
                    : `${total} piece(s) delivered; ${order.totalQuantity - deliveredQuantity} to go.`);
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// Takes back the last delivery (recorded by mistake).
const undoLastDelivery = async (vendorId, orderId, actor) => {
    try {
        return await orderService.withOrderLock(vendorId, orderId, async () => {
            try {
                const order = await orderService.findLiveOrder(vendorId, orderId, { deliveries: 1, deliveredQuantity: 1 });
                if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);
                const last = (order.deliveries || []).at(-1);
                if (!last) return common.returnResult(false, 400, 'Nothing has been delivered on this order.');
                await Order.updateOne(
                    { _id: order._id, vendorId },
                    {
                        $set: { deliveredQuantity: Math.max((order.deliveredQuantity || 0) - last.pieces, 0), deliveredAt: null, updatedBy: actor._id || null },
                        $pop: { deliveries: 1 }
                    }
                );
                await orderProgressService.refreshOrderStage(vendorId, order._id);
                return common.returnResult(true, 200, `Delivery of ${last.pieces} piece(s) on ${toDay(last.date)} undone.`);
            } catch (err) {
                throw err;
            }
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Dashboard: where are my clothes
// ---------------------------------------------------------------------------

// Orders in work read for the step cards, and rows kept per card.
const BOARD_ORDERS_MAX = 1000;
const BOARD_ROWS_MAX = 200;
const BOARD_ORDER_PROJECTION = Object.freeze({
    orderNumber: 1,
    deliveryDate: 1,
    customer: 1,
    'items.clothTypeId': 1,
    'items.clothTypeName': 1,
    'items.flow': 1,
    'items.blocks.subTypeId': 1,
    'items.blocks.subTypeName': 1,
    'items.blocks.sets.key': 1,
    'items.blocks.sets.quantity': 1
});

/**
 * Works that get a card: every live work that is a step with a next step in
 * an active flow, plus any work with pieces waiting - in Work Master order.
 */
const boardWorks = async (vendorId, works, waitingWorkIds) => {
    try {
        const flows = await FlowMaster.find({ vendorId, status: 'A' }, { steps: 1 }).limit(FLOW_OPTIONS_LIMIT).lean();
        const wanted = new Set(waitingWorkIds);
        flows.forEach((flow) => {
            const ids = (flow.steps || []).filter((step) => step.workId).map((step) => String(step.workId));
            ids.slice(0, -1).forEach((id) => wanted.add(id));
        });
        return works.filter((work) => wanted.has(String(work._id)));
    } catch (err) {
        throw err;
    }
};

/**
 * Pieces of one set waiting after each step of its flow (not the last):
 *   done      - finished (In House) / returned (Out House) and not yet
 *               given to any later step
 *   tentative - Out House only: still out, due back by today (not confirmed)
 * Pieces given to a later step count as moved on.
 */
const setWaiting = (set, byWork, dueBackByWork, locationOf) => {
    try {
        const steps = set.flow?.steps || [];
        const rows = [];
        for (let i = 0; i < steps.length - 1; i += 1) {
            const workKey = String(steps[i].workId);
            let moved = 0;
            for (let j = i + 1; j < steps.length; j += 1) moved = Math.max(moved, byWork?.get(String(steps[j].workId))?.held || 0);
            const done = Math.max((byWork?.get(workKey)?.completed || 0) - moved, 0);
            let tentative = 0;
            const dueBack = locationOf(workKey) === WORK_LOCATIONS.OUT_HOUSE ? (dueBackByWork.get(workKey) || []) : [];
            if (dueBack.length) {
                const out = dueBack.reduce((sum, a) => sum + a.pieces - a.completedPieces, 0);
                tentative = Math.min(out, Math.max(set.quantity - moved - done, 0));
            }
            if (done + tentative > 0) {
                rows.push({ workKey, done, tentative, dueBack: tentative ? dueBack : [], nextWork: steps[i + 1] });
            }
        }
        return rows;
    } catch (err) {
        throw err;
    }
};

/**
 * The shop at a glance:
 *   readyOrders - orders ready for the customer
 *   steps       - one card per work (Work Master order): pieces done at that
 *                 step and waiting for the next one, each with its order,
 *                 measurement and next work; Out House works also hold the
 *                 pieces due back by today but not confirmed ("tentatively")
 */
const fetchDashboard = async (vendorId) => {
    try {
        const startOfToday = today();
        const [readyOrders, orders] = await Promise.all([
            Order.countDocuments({ vendorId, status: 'A', workStage: ORDER_WORK_STAGES.READY }),
            Order.find({ vendorId, status: 'A', workStage: ORDER_WORK_STAGES.IN_WORK }, BOARD_ORDER_PROJECTION)
                .sort({ deliveryDate: 1, _id: 1 })
                .limit(BOARD_ORDERS_MAX)
                .lean()
        ]);
        const assignments = orders.length === 0 ? [] : await WorkAssignment.find(
            { vendorId, orderId: { $in: orders.map((o) => o._id) }, status: 'A', workStatus: { $in: HOLDING_WORK_STATUSES } },
            { history: 0, receipts: 0 }
        ).lean();

        const byOrder = new Map();
        assignments.forEach((a) => {
            const key = String(a.orderId);
            if (!byOrder.has(key)) byOrder.set(key, []);
            byOrder.get(key).push(a);
        });

        const liveWorks = await fetchWorkOptions(vendorId);
        const locationById = new Map(liveWorks.map((w) => [String(w._id), w.workLocation]));
        const locationOf = (workKey) => locationById.get(workKey) || WORK_LOCATIONS.IN_HOUSE;

        // workId string -> { done, tentative, rows }
        const waiting = new Map();
        for (const order of orders) {
            const list = byOrder.get(String(order._id)) || [];
            if (list.length === 0) continue;
            const counts = orderProgressService.countPieces(list);
            // lineKey -> workId -> open assignments due back by today
            const dueBack = new Map();
            list.forEach((a) => {
                if (!OPEN_WORK_STATUSES.includes(a.workStatus) || !a.endDate || a.endDate > startOfToday) return;
                const lineKey = orderProgressService.lineKeyOf(a.clothTypeId, a.subTypeId, a.setKey);
                if (!dueBack.has(lineKey)) dueBack.set(lineKey, new Map());
                const byWork = dueBack.get(lineKey);
                if (!byWork.has(String(a.workId))) byWork.set(String(a.workId), []);
                byWork.get(String(a.workId)).push(a);
            });
            for (const set of orderProgressService.listOrderSets(order)) {
                const rows = setWaiting(set, counts.get(set.lineKey), dueBack.get(set.lineKey) || new Map(), locationOf);
                for (const row of rows) {
                    if (!waiting.has(row.workKey)) waiting.set(row.workKey, { done: 0, tentative: 0, rows: [] });
                    const card = waiting.get(row.workKey);
                    card.done += row.done;
                    card.tentative += row.tentative;
                    if (card.rows.length < BOARD_ROWS_MAX) card.rows.push({ order, set, ...row });
                }
            }
        }

        const works = await boardWorks(vendorId, liveWorks, [...waiting.keys()]);
        const steps = works.map((work) => ({ work, ...(waiting.get(String(work._id)) || { done: 0, tentative: 0, rows: [] }) }));
        return common.returnResult(true, 200, 'Dashboard fetched successfully', { readyOrders, steps });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// My Work - a worker's own in-house work
// ---------------------------------------------------------------------------

const MY_WORK_FILTER = (userId) => ({ workerId: userId, workLocation: WORK_LOCATIONS.IN_HOUSE });

/**
 * @param {Object} query - validated myWorkQuerySchema: view 'open' | 'done'
 */
const fetchMyWork = async (vendorId, userId, { view, page, limit }) => {
    try {
        const filter = { ...MY_WORK_FILTER(userId), workStatus: view === 'done' ? WORK_STATUSES.COMPLETED : { $in: OPEN_WORK_STATUSES } };
        const sort = view === 'done' ? { completedDate: -1, _id: -1 } : { priorityRank: -1, endDate: 1, createdAt: 1 };
        const [result, counts] = await Promise.all([
            common.getDocuments(WorkAssignment, vendorId, filter, { status: 'A', sort, select: { history: 0 }, page, limit }),
            WorkAssignment.aggregate([
                { $match: { vendorId: new mongoose.Types.ObjectId(String(vendorId)), status: 'A', ...MY_WORK_FILTER(new mongoose.Types.ObjectId(String(userId))), workStatus: { $in: OPEN_WORK_STATUSES } } },
                { $group: { _id: '$workStatus', count: { $sum: 1 }, pieces: { $sum: { $subtract: ['$pieces', '$completedPieces'] } } } }
            ])
        ]);
        if (!result.isSuccess) return result;
        const summary = { assigned: 0, inProgress: 0, piecesLeft: 0 };
        counts.forEach((entry) => {
            if (entry._id === WORK_STATUSES.ASSIGNED) summary.assigned = entry.count;
            if (entry._id === WORK_STATUSES.IN_PROGRESS) summary.inProgress = entry.count;
            summary.piecesLeft += entry.pieces;
        });
        const { documents, total } = result.meta;
        return common.returnResult(true, 200, 'Your work fetched successfully', {
            assignments: documents,
            summary,
            pagination: { total, page: result.meta.page, limit: result.meta.limit, totalPages: Math.max(Math.ceil(total / result.meta.limit), 1) }
        });
    } catch (err) {
        throw err;
    }
};

// The worker starts their own in-house work today.
const startMyWork = async (vendorId, id, actor) => {
    try {
        return await giveAssignment(vendorId, id, { date: null }, actor, MY_WORK_FILTER(actor._id));
    } catch (err) {
        throw err;
    }
};

// The worker marks pieces of their own in-house work done today.
const completeMyWork = async (vendorId, id, { pieces, note }, actor) => {
    try {
        return await receiveAssignment(vendorId, id, { pieces, date: null, note }, actor, MY_WORK_FILTER(actor._id));
    } catch (err) {
        throw err;
    }
};

export default {
    fetchWorkers,
    fetchFilterOptions,
    fetchOrderWork,
    setItemFlow,
    assignWork,
    fetchAssignments,
    fetchAssignmentById,
    updateAssignment,
    giveAssignment,
    receiveAssignment,
    undoReceipt,
    cancelAssignment,
    reassignAssignment,
    deliverOrder,
    undoLastDelivery,
    fetchDashboard,
    fetchMyWork,
    startMyWork,
    completeMyWork
};
