import mongoose from 'mongoose';
import Order, { ORDER_WORK_STAGES } from '../models/Order.js';
import FlowMaster from '../models/FlowMaster.js';
import WorkMaster from '../models/WorkMaster.js';
import User from '../models/User.js';
import WorkAssignment, {
    WORK_STATUSES,
    OPEN_WORK_STATUSES,
    WORK_PRIORITY_RANK,
    ASSIGNMENT_HISTORY_MAX,
    ASSIGNMENT_RECEIPTS_MAX
} from '../models/WorkAssignment.js';
import { WORK_LOCATIONS } from '../models/WorkMaster.js';
import { ORDER_DELIVERIES_MAX } from '../models/Order.js';
import orderService from './orderService.js';
import orderProgressService from './orderProgressService.js';
import { LIVE_STATUSES } from './common/precedenceService.js';
import { DEFAULT_TIMEZONE, todayString, startOfDay, toDayString } from '../utils/zonedDate.js';
import common from '../utils/common.js';

// ---------------------------------------------------------------------------
// Work assignment: after an order is taken, its pieces are given to workers
// work by work (Cutting -> Stitching -> ...), following each cloth's flow -
// which may be left (the screen warns first) - then handed to the customer.
//
//   assign   - some pieces of one or more measurement sets, one work, one
//              worker (the worker must have that work in Users)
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
const DASHBOARD_LIST_LIMIT = 50;
const DASHBOARD_SHORT_LIST_LIMIT = 10;
const FLOW_OPTIONS_LIMIT = 200;
const WORKER_OPTIONS_LIMIT = 500;
const ORDER_NOT_FOUND = 'Order not found.';
const ASSIGNMENT_NOT_FOUND = 'Work assignment not found.';
export const OUT_OF_ORDER_CODE = 'OUT_OF_ORDER';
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
            orderNumber: 1, orderDate: 1, customer: 1, items: 1, totalQuantity: 1, status: 1, workStage: 1, deliveredQuantity: 1, deliveries: 1, deliveredAt: 1
        });
        if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);

        const [assignments, flows, works] = await Promise.all([
            WorkAssignment.find({ vendorId, orderId: order._id }, { history: 0 })
                .sort({ createdAt: 1, _id: 1 })
                .limit(MAX_ORDER_ASSIGNMENTS)
                .lean(),
            fetchFlowOptions(vendorId),
            fetchWorkOptions(vendorId)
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
        return common.returnResult(true, 200, 'Order work fetched successfully', { order, sets, assignments, flows, works });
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
                    const flow = await FlowMaster.findOne({ _id: flowId, vendorId, status: 'A' }, { name: 1, steps: 1 }).lean();
                    if (!flow) return common.returnResult(false, 404, 'This flow is no longer active. Pick another one.');
                    snapshot = await orderProgressService.toFlowSnapshot(vendorId, flow);
                    if (!snapshot) return common.returnResult(false, 400, `"${flow.name}" has no steps linked to works. Fix it in Flow Master first.`);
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
 * Gives pieces of one or more sets of an order to one worker for one work.
 * Refused (409, code OUT_OF_ORDER, with the details) when the cloth's flow
 * has works before this one not done for those pieces - unless the user
 * confirmed (confirmOutOfOrder).
 * @param {Object} data - validated assignWorkSchema, ids decoded
 */
const assignWork = async (vendorId, orderId, data, actor) => {
    try {
        const { workId, workerId, lines, priority, startDate, endDate, instructions, handOver, givenDate, confirmOutOfOrder } = data;
        return await orderService.withOrderLock(vendorId, orderId, async () => {
            try {
                const order = await orderService.findLiveOrder(vendorId, orderId, { orderNumber: 1, orderDate: 1, customer: 1, items: 1, status: 1 });
                if (!order) return common.returnResult(false, 404, ORDER_NOT_FOUND);
                if (order.status !== 'A') return common.returnResult(false, 409, 'This order is inactive. Activate it before giving work.');

                const work = await WorkMaster.findOne({ _id: workId, vendorId, status: 'A' }, { name: 1, workLocation: 1 }).lean();
                if (!work) return common.returnResult(false, 404, 'This work is no longer active. Pick another work.');
                const worker = await findWorker(vendorId, workerId, work._id);
                if (!worker) return common.returnResult(false, 404, `This worker is no longer active or no longer does ${work.name}. Pick another worker.`);

                const given = handOver ? (toDate(givenDate) || today()) : null;
                if (given && given < startOfDay(toDay(order.orderDate), TIMEZONE)) {
                    return common.returnResult(false, 400, 'The given date cannot be before the order date.');
                }

                const setsByLine = new Map(orderProgressService.listOrderSets(order).map((set) => [set.lineKey, set]));
                const counts = orderProgressService.countPieces(await orderProgressService.loadHoldingAssignments(vendorId, order._id));
                const warnings = [];
                const picked = [];
                for (const line of lines) {
                    const set = setsByLine.get(orderProgressService.lineKeyOf(line.clothTypeId, line.subTypeId, line.setKey));
                    if (!set) return common.returnResult(false, 409, 'A measurement picked is no longer on the order. Reload the page.');
                    const label = orderProgressService.setLabel(set.clothTypeName, set.subTypeName, set.setNumber);
                    const byWork = counts.get(set.lineKey);
                    const held = byWork?.get(String(work._id))?.held || 0;
                    const left = set.quantity - held;
                    if (line.pieces > left) {
                        return common.returnResult(false, 409, left > 0
                            ? `${label}: only ${left} piece(s) are left to give for ${work.name}.`
                            : `${label}: every piece is already given for ${work.name}.`);
                    }
                    const short = flowShortfall(set, work._id, byWork, held + line.pieces);
                    if (short.length > 0) {
                        warnings.push({
                            field: 'outOfOrder',
                            message: `${label}: ${short.map((step) => `${step.name} done for ${step.done} of ${held + line.pieces} piece(s)`).join(', ')}.`
                        });
                    }
                    picked.push({ set, pieces: line.pieces });
                }
                if (warnings.length > 0 && !confirmOutOfOrder) {
                    return common.returnResult(false, 409, `${work.name} comes later in the flow. Give it anyway?`, { code: OUT_OF_ORDER_CODE, warnings });
                }

                const now = new Date();
                const priorityValue = priority;
                const docs = picked.map(({ set, pieces }) => ({
                    vendorId,
                    orderId: order._id,
                    orderNumber: order.orderNumber,
                    customerName: order.customer?.name ?? null,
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
                    priority: priorityValue,
                    priorityRank: WORK_PRIORITY_RANK[priorityValue],
                    startDate: toDate(startDate),
                    endDate: toDate(endDate),
                    instructions,
                    workStatus: given ? WORK_STATUSES.IN_PROGRESS : WORK_STATUSES.ASSIGNED,
                    givenDate: given,
                    history: [
                        historyEntry('ASSIGNED', actor, `${pieces} piece(s) to ${worker.name}${warnings.length ? ' (out of flow order)' : ''}`),
                        ...(given ? [historyEntry('GIVEN', actor, `Given on ${toDay(given)}`)] : [])
                    ],
                    status: 'A',
                    createdBy: actor._id || null,
                    activeMarkedBy: actor._id || null,
                    activeMarkedDate: now
                }));
                const created = await WorkAssignment.insertMany(docs);
                await orderProgressService.refreshOrderStage(vendorId, order._id);
                const total = picked.reduce((sum, entry) => sum + entry.pieces, 0);
                return common.returnResult(true, 201, `${total} piece(s) given to ${worker.name} for ${work.name}.`, {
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
 * Pieces, priority, dates and instructions of open work. Pieces cannot go
 * below what is done, nor above what the set has left for this work.
 */
const updateAssignment = async (vendorId, id, data, actor) => {
    try {
        return await withAssignment(vendorId, id, {}, async (assignment) => {
            try {
                if (!OPEN_WORK_STATUSES.includes(assignment.workStatus)) return notOpenResult(assignment);
                const { pieces, priority, startDate, endDate, instructions } = data;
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
                    instructions,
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
                const completed = assignment.completedPieces + count;
                const finished = completed === assignment.pieces;
                const set = { completedPieces: completed, givenDate, updatedBy: actor._id || null };
                set.workStatus = finished ? WORK_STATUSES.COMPLETED : WORK_STATUSES.IN_PROGRESS;
                if (finished) set.completedDate = received;
                const entries = [];
                if (!assignment.givenDate) entries.push(historyEntry('GIVEN', actor, `${outHouse ? 'Given out' : 'Handed over'} on ${toDay(givenDate)}`));
                entries.push(historyEntry('RECEIVED', actor, `${count} piece(s) ${outHouse ? 'returned' : 'done'} on ${toDay(received)}${note ? ` - ${note}` : ''}`));
                if (finished) entries.push(historyEntry('COMPLETED', actor));

                const updated = await WorkAssignment.updateOne(
                    { _id: assignment._id, vendorId, completedPieces: assignment.completedPieces },
                    {
                        $set: set,
                        $push: {
                            receipts: { pieces: count, date: received, note: note || null, recordedBy: actor._id || null, recordedByName: actor.name || null, recordedAt: new Date() },
                            history: { $each: entries, $slice: -ASSIGNMENT_HISTORY_MAX }
                        }
                    }
                );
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

const DASHBOARD_ROW = Object.freeze({
    orderId: 1, orderNumber: 1, customerName: 1, clothTypeName: 1, subTypeName: 1, setNumber: 1,
    workName: 1, workLocation: 1, workerId: 1, workerName: 1, pieces: 1, completedPieces: 1,
    priority: 1, endDate: 1, givenDate: 1, workStatus: 1
});

const fetchDashboard = async (vendorId) => {
    try {
        const vendor = new mongoose.Types.ObjectId(String(vendorId));
        const startOfToday = today();
        const weekAgo = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);
        const open = { vendorId: vendor, status: 'A', workStatus: { $in: OPEN_WORK_STATUSES } };
        const left = { $subtract: ['$pieces', '$completedPieces'] };
        const isOverdue = { $and: [{ $ne: ['$endDate', null] }, { $lt: ['$endDate', startOfToday] }] };
        const orderRow = { orderNumber: 1, orderDate: 1, customer: 1, totalQuantity: 1, deliveredQuantity: 1, workStage: 1 };

        const [stages, [facets], pendingOrders, readyOrders, doneThisWeek] = await Promise.all([
            Order.aggregate([
                { $match: { vendorId: vendor, status: 'A' } },
                { $group: { _id: '$workStage', count: { $sum: 1 } } }
            ]),
            WorkAssignment.aggregate([
                { $match: open },
                {
                    $facet: {
                        totals: [{
                            $group: {
                                _id: null,
                                openAssignments: { $sum: 1 },
                                notGivenPieces: { $sum: { $cond: [{ $eq: ['$workStatus', WORK_STATUSES.ASSIGNED] }, '$pieces', 0] } },
                                inHandPieces: { $sum: { $cond: [{ $eq: ['$workStatus', WORK_STATUSES.IN_PROGRESS] }, left, 0] } },
                                outHousePieces: {
                                    $sum: {
                                        $cond: [{ $and: [{ $eq: ['$workStatus', WORK_STATUSES.IN_PROGRESS] }, { $eq: ['$workLocation', WORK_LOCATIONS.OUT_HOUSE] }] }, left, 0]
                                    }
                                },
                                overdue: { $sum: { $cond: [isOverdue, 1, 0] } },
                                urgent: { $sum: { $cond: [{ $eq: ['$priority', 'URGENT'] }, 1, 0] } }
                            }
                        }],
                        byWork: [
                            {
                                $group: {
                                    _id: '$workId',
                                    workName: { $last: '$workName' },
                                    workLocation: { $last: '$workLocation' },
                                    notGivenPieces: { $sum: { $cond: [{ $eq: ['$workStatus', WORK_STATUSES.ASSIGNED] }, '$pieces', 0] } },
                                    inHandPieces: { $sum: { $cond: [{ $eq: ['$workStatus', WORK_STATUSES.IN_PROGRESS] }, left, 0] } },
                                    overdue: { $sum: { $cond: [isOverdue, 1, 0] } }
                                }
                            },
                            { $sort: { inHandPieces: -1, notGivenPieces: -1 } }
                        ],
                        byWorker: [
                            {
                                $group: {
                                    _id: '$workerId',
                                    workerName: { $last: '$workerName' },
                                    openAssignments: { $sum: 1 },
                                    notGivenPieces: { $sum: { $cond: [{ $eq: ['$workStatus', WORK_STATUSES.ASSIGNED] }, '$pieces', 0] } },
                                    inHandPieces: { $sum: { $cond: [{ $eq: ['$workStatus', WORK_STATUSES.IN_PROGRESS] }, left, 0] } },
                                    outHousePieces: {
                                        $sum: {
                                            $cond: [{ $and: [{ $eq: ['$workStatus', WORK_STATUSES.IN_PROGRESS] }, { $eq: ['$workLocation', WORK_LOCATIONS.OUT_HOUSE] }] }, left, 0]
                                        }
                                    },
                                    overdue: { $sum: { $cond: [isOverdue, 1, 0] } }
                                }
                            },
                            { $sort: { inHandPieces: -1, notGivenPieces: -1 } },
                            { $limit: DASHBOARD_LIST_LIMIT }
                        ],
                        outHouse: [
                            { $match: { workStatus: WORK_STATUSES.IN_PROGRESS, workLocation: WORK_LOCATIONS.OUT_HOUSE } },
                            { $sort: { givenDate: 1, _id: 1 } },
                            { $limit: DASHBOARD_LIST_LIMIT },
                            { $project: DASHBOARD_ROW }
                        ],
                        overdue: [
                            { $match: { endDate: { $ne: null, $lt: startOfToday } } },
                            { $sort: { endDate: 1, priorityRank: -1 } },
                            { $limit: DASHBOARD_SHORT_LIST_LIMIT * 2 },
                            { $project: DASHBOARD_ROW }
                        ],
                        urgent: [
                            { $match: { priority: { $in: ['URGENT', 'HIGH'] }, $or: [{ endDate: null }, { endDate: { $gte: startOfToday } }] } },
                            { $sort: { priorityRank: -1, endDate: 1 } },
                            { $limit: DASHBOARD_SHORT_LIST_LIMIT },
                            { $project: DASHBOARD_ROW }
                        ]
                    }
                }
            ]),
            Order.find({ vendorId, status: 'A', workStage: ORDER_WORK_STAGES.PENDING }, orderRow).sort({ orderDate: 1 }).limit(DASHBOARD_SHORT_LIST_LIMIT).lean(),
            Order.find({ vendorId, status: 'A', workStage: ORDER_WORK_STAGES.READY }, orderRow).sort({ orderDate: 1 }).limit(DASHBOARD_SHORT_LIST_LIMIT).lean(),
            WorkAssignment.countDocuments({ vendorId, status: 'A', workStatus: WORK_STATUSES.COMPLETED, completedDate: { $gte: weekAgo } })
        ]);

        const stageCounts = Object.fromEntries(Object.values(ORDER_WORK_STAGES).map((stage) => [stage, 0]));
        stages.forEach((entry) => { stageCounts[entry._id || ORDER_WORK_STAGES.PENDING] += entry.count; });
        return common.returnResult(true, 200, 'Dashboard fetched successfully', {
            stageCounts,
            totals: { ...(facets.totals[0] || { openAssignments: 0, notGivenPieces: 0, inHandPieces: 0, outHousePieces: 0, overdue: 0, urgent: 0 }), doneThisWeek },
            byWork: facets.byWork,
            byWorker: facets.byWorker,
            outHouse: facets.outHouse,
            overdue: facets.overdue,
            urgent: facets.urgent,
            pendingOrders,
            readyOrders
        });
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
