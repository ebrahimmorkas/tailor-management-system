import workAssignmentService, { toDay } from '../services/workAssignmentService.js';
import { OPEN_WORK_STATUSES } from '../models/WorkAssignment.js';
import { WORK_ASSIGNMENT_LIMITS } from '../middlewares/validations/workAssignmentValidations.js';
import { todayString, DEFAULT_TIMEZONE } from '../utils/zonedDate.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Raw ids never leave the server; dates travel as 'YYYY-MM-DD' (vendor's day).

const INVALID_ORDER_ID = 'Invalid order id.';
const INVALID_ID = 'Invalid work assignment id.';
const INVALID_REQUEST = 'Something in this request is invalid. Please reload the page and try again.';

const actorOf = (req) => {
    try {
        return { _id: req.user._id, name: req.authUser?.name || null };
    } catch (err) {
        throw err;
    }
};

const encodeOrNull = (id) => {
    try {
        return id ? common.encodeId(id) : null;
    } catch (err) {
        throw err;
    }
};

// Decodes an optional id: undefined/null stays null; a bad one -> false.
const decodeOptional = (value) => {
    try {
        if (value === null || value === undefined) return null;
        return common.tryDecodeId(value) || false;
    } catch (err) {
        throw err;
    }
};

const isOverdue = (assignment, today) => {
    try {
        return OPEN_WORK_STATUSES.includes(assignment.workStatus) && !!assignment.endDate && toDay(assignment.endDate) < today;
    } catch (err) {
        throw err;
    }
};

const formatHistory = (entry) => {
    try {
        return { action: entry.action, at: entry.at, byName: entry.byName || null, note: entry.note || null };
    } catch (err) {
        throw err;
    }
};

// One assignment. withHistory: the full history (one assignment's view).
export const formatAssignment = (assignment, today, withHistory = false) => {
    try {
        const formatted = {
            _id: common.encodeId(assignment._id),
            orderId: common.encodeId(assignment.orderId),
            orderNumber: assignment.orderNumber,
            customerName: assignment.customerName || null,
            customerPhone: assignment.customerPhone || null,
            clothTypeId: common.encodeId(assignment.clothTypeId),
            clothTypeName: assignment.clothTypeName,
            subTypeId: encodeOrNull(assignment.subTypeId),
            subTypeName: assignment.subTypeName || null,
            setKey: assignment.setKey,
            setNumber: assignment.setNumber,
            workId: common.encodeId(assignment.workId),
            workName: assignment.workName,
            workLocation: assignment.workLocation,
            workerId: common.encodeId(assignment.workerId),
            workerName: assignment.workerName,
            pieces: assignment.pieces,
            completedPieces: assignment.completedPieces || 0,
            priority: assignment.priority,
            startDate: toDay(assignment.startDate),
            endDate: toDay(assignment.endDate),
            instructions: assignment.instructions || null,
            workStatus: assignment.workStatus,
            givenDate: toDay(assignment.givenDate),
            completedDate: toDay(assignment.completedDate),
            receipts: (assignment.receipts || []).map((receipt) => ({
                pieces: receipt.pieces,
                date: toDay(receipt.date),
                note: receipt.note || null,
                recordedByName: receipt.recordedByName || null
            })),
            cancelReason: assignment.cancelReason || null,
            isOverdue: isOverdue(assignment, today),
            createdAt: assignment.createdAt,
            updatedAt: assignment.updatedAt
        };
        if (withHistory) formatted.history = (assignment.history || []).map(formatHistory).reverse();
        return formatted;
    } catch (err) {
        throw err;
    }
};

const formatFlowOption = (flow) => {
    try {
        return {
            _id: common.encodeId(flow._id),
            name: flow.name,
            isDefault: !!flow.isDefault,
            steps: flow.steps.map((step) => ({ workId: common.encodeId(step.workId), name: step.name }))
        };
    } catch (err) {
        throw err;
    }
};

const formatItemFlow = (flow) => {
    try {
        if (!flow) return null;
        return {
            flowId: common.encodeId(flow.flowId),
            name: flow.name,
            steps: (flow.steps || []).map((step) => ({ workId: common.encodeId(step.workId), name: step.name }))
        };
    } catch (err) {
        throw err;
    }
};

const formatWorkOption = (work) => {
    try {
        return { _id: common.encodeId(work._id), name: work.name, workLocation: work.workLocation, status: work.status };
    } catch (err) {
        throw err;
    }
};

// The order's work screen: cloths (with their flow) > sets with counts.
const formatOrderWork = ({ order, sets, assignments, flows, works, skippedByType }, today) => {
    try {
        const items = [];
        const byCloth = new Map();
        sets.forEach((set) => {
            const key = String(set.clothTypeId);
            if (!byCloth.has(key)) {
                const item = order.items.find((i) => String(i.clothTypeId) === key);
                const entry = {
                    clothTypeId: common.encodeId(set.clothTypeId),
                    clothTypeName: set.clothTypeName,
                    flow: formatItemFlow(item?.flow),
                    // Works this cloth does not need (Types of Clothes) - never offered to give.
                    skippedWorkIds: [...(skippedByType?.get(key) || [])].map((workId) => common.encodeId(workId)),
                    sets: []
                };
                byCloth.set(key, entry);
                items.push(entry);
            }
            byCloth.get(key).sets.push({
                clothTypeId: common.encodeId(set.clothTypeId),
                subTypeId: encodeOrNull(set.subTypeId),
                subTypeName: set.subTypeName,
                setKey: set.setKey,
                setNumber: set.setNumber,
                quantity: set.quantity,
                description: set.description,
                measurements: set.measurements.map((m) => ({ name: m.name, code: m.code || null, value: m.value })),
                readyPieces: set.readyPieces,
                deliveredPieces: set.deliveredPieces,
                works: set.works.map((entry) => ({
                    workId: common.encodeId(entry.workId),
                    workName: entry.workName,
                    held: entry.held,
                    completed: entry.completed,
                    open: entry.open
                }))
            });
        });
        return {
            order: {
                _id: common.encodeId(order._id),
                orderNumber: order.orderNumber,
                orderDate: toDay(order.orderDate),
                deliveryDate: toDay(order.deliveryDate),
                customer: {
                    name: order.customer?.name ?? null,
                    billNumber: order.customer?.billNumber ?? null,
                    phoneNumber: order.customer?.phoneNumber ?? null
                },
                status: order.status,
                totalQuantity: order.totalQuantity,
                deliveredQuantity: order.deliveredQuantity || 0,
                workStage: order.workStage || 'PENDING',
                deliveredAt: toDay(order.deliveredAt)
            },
            items,
            assignments: assignments.map((a) => formatAssignment(a, today)),
            deliveries: (order.deliveries || []).map((delivery) => ({
                date: toDay(delivery.date),
                pieces: delivery.pieces,
                note: delivery.note || null,
                recordedByName: delivery.recordedByName || null,
                lines: delivery.lines.map((l) => ({
                    clothTypeId: common.encodeId(l.clothTypeId),
                    subTypeId: encodeOrNull(l.subTypeId),
                    setKey: l.setKey,
                    pieces: l.pieces
                }))
            })).reverse(),
            flows: flows.map(formatFlowOption),
            works: works.map(formatWorkOption),
            today,
            limits: WORK_ASSIGNMENT_LIMITS
        };
    } catch (err) {
        throw err;
    }
};

const todayOf = () => {
    try {
        return todayString(DEFAULT_TIMEZONE);
    } catch (err) {
        throw err;
    }
};

// Decodes the ids of the lines of an assign / deliver body; null if any is bad.
const decodeLines = (lines) => {
    try {
        const decoded = lines.map((l) => ({
            ...l,
            clothTypeId: common.tryDecodeId(l.clothTypeId),
            subTypeId: decodeOptional(l.subTypeId)
        }));
        return decoded.every((l) => l.clothTypeId && l.subTypeId !== false) ? decoded : null;
    } catch (err) {
        throw err;
    }
};

// A 409 that asks the user to confirm carries its details as errors.
const sendResultError = (res, result) => {
    try {
        return common.sendError(res, result.statusCode, result.message, result.meta?.warnings || null);
    } catch (err) {
        throw err;
    }
};

// --- Order work screen --------------------------------------------------------

const getOrderWork = async (req, res) => {
    try {
        const orderId = common.tryDecodeId(req.params.orderId);
        if (!orderId) return common.sendError(res, 400, INVALID_ORDER_ID);
        const result = await workAssignmentService.fetchOrderWork(req.vendorId, orderId);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, formatOrderWork(result.meta, todayOf()));
    } catch (error) {
        logger.logException('workAssignmentController: getOrderWork - Exception while fetching order work', { error });
    }
};

const getWorkers = async (req, res) => {
    try {
        const workId = common.tryDecodeId(req.params.workId);
        if (!workId) return common.sendError(res, 400, 'Invalid work id.');
        const result = await workAssignmentService.fetchWorkers(req.vendorId, workId);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const { work, workers } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            work: formatWorkOption(work),
            workers: workers.map((w) => ({ _id: common.encodeId(w._id), name: w.name, openAssignments: w.openAssignments, openPieces: w.openPieces }))
        });
    } catch (error) {
        logger.logException('workAssignmentController: getWorkers - Exception while fetching workers', { error });
    }
};

const getFilterOptions = async (req, res) => {
    try {
        const result = await workAssignmentService.fetchFilterOptions(req.vendorId);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, {
            works: result.meta.works.map(formatWorkOption),
            workers: result.meta.workers.map((w) => ({ _id: common.encodeId(w._id), name: w.name, status: w.status }))
        });
    } catch (error) {
        logger.logException('workAssignmentController: getFilterOptions - Exception while fetching filter options', { error });
    }
};

const setItemFlow = async (req, res) => {
    try {
        const orderId = common.tryDecodeId(req.params.orderId);
        const clothTypeId = common.tryDecodeId(req.body.clothTypeId);
        const flowId = decodeOptional(req.body.flowId);
        if (!orderId || !clothTypeId || flowId === false) return common.sendError(res, 400, INVALID_REQUEST);
        const result = await workAssignmentService.setItemFlow(req.vendorId, orderId, { clothTypeId, flowId }, actorOf(req));
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('workAssignmentController: setItemFlow - Exception while changing cloth flow', { error });
    }
};

const assignWork = async (req, res) => {
    try {
        const orderId = common.tryDecodeId(req.params.orderId);
        const workId = common.tryDecodeId(req.body.workId);
        const fromWorkId = decodeOptional(req.body.fromWorkId);
        const shares = req.body.shares.map((entry) => ({
            // The worker's own priority and dates.
            ...entry,
            workerId: common.tryDecodeId(entry.workerId),
            lines: decodeLines(entry.lines)
        }));
        if (!orderId || !workId || fromWorkId === false || shares.some((entry) => !entry.workerId || !entry.lines)) {
            return common.sendError(res, 400, INVALID_REQUEST);
        }
        if (fromWorkId && String(fromWorkId) === String(workId)) return common.sendError(res, 400, 'Pick a different work to move the pieces to.');
        // Two encodings of one worker would slip past the schema's unique check.
        if (new Set(shares.map((entry) => String(entry.workerId))).size !== shares.length) {
            return common.sendError(res, 400, 'The same worker is picked twice.');
        }
        const result = await workAssignmentService.assignWork(req.vendorId, orderId, { ...req.body, workId, fromWorkId, shares }, actorOf(req));
        if (!result.isSuccess) return sendResultError(res, result);
        return common.sendSuccess(res, result.statusCode, result.message, {
            assignmentIds: result.meta.assignmentIds.map((id) => common.encodeId(id))
        });
    } catch (error) {
        logger.logException('workAssignmentController: assignWork - Exception while assigning work', { error });
    }
};

const deliverOrder = async (req, res) => {
    try {
        const orderId = common.tryDecodeId(req.params.orderId);
        const lines = decodeLines(req.body.lines);
        if (!orderId || !lines) return common.sendError(res, 400, INVALID_REQUEST);
        const result = await workAssignmentService.deliverOrder(req.vendorId, orderId, { ...req.body, lines }, actorOf(req));
        if (!result.isSuccess) return sendResultError(res, result);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('workAssignmentController: deliverOrder - Exception while delivering order', { error });
    }
};

const undoLastDelivery = async (req, res) => {
    try {
        const orderId = common.tryDecodeId(req.params.orderId);
        if (!orderId) return common.sendError(res, 400, INVALID_ORDER_ID);
        const result = await workAssignmentService.undoLastDelivery(req.vendorId, orderId, actorOf(req));
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('workAssignmentController: undoLastDelivery - Exception while undoing delivery', { error });
    }
};

// --- Assignments list / one assignment ---------------------------------------

const getAssignments = async (req, res) => {
    try {
        const query = { ...req.query };
        for (const field of ['workId', 'workerId', 'orderId']) {
            query[field] = decodeOptional(query[field]);
            if (query[field] === false) return common.sendError(res, 400, INVALID_REQUEST);
        }
        const result = await workAssignmentService.fetchAssignments(req.vendorId, query);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const today = todayOf();
        return common.sendSuccess(res, result.statusCode, result.message, {
            assignments: result.meta.assignments.map((a) => formatAssignment(a, today)),
            pagination: result.meta.pagination,
            limits: WORK_ASSIGNMENT_LIMITS,
            today
        });
    } catch (error) {
        logger.logException('workAssignmentController: getAssignments - Exception while fetching assignments', { error });
    }
};

const getAssignmentById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, INVALID_ID);
        const result = await workAssignmentService.fetchAssignmentById(req.vendorId, id);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message, formatAssignment(result.meta.assignment, todayOf(), true));
    } catch (error) {
        logger.logException('workAssignmentController: getAssignmentById - Exception while fetching assignment', { error });
    }
};

// Factory for the actions on one assignment: (vendorId, id, body, actor).
const assignmentAction = (name, serviceFn, decodeBody = null) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, INVALID_ID);
        let body = req.body || {};
        if (decodeBody) {
            body = decodeBody(body);
            if (!body) return common.sendError(res, 400, INVALID_REQUEST);
        }
        const result = await serviceFn(req.vendorId, id, body, actorOf(req));
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException(`workAssignmentController: ${name} - Exception while changing assignment`, { error });
    }
};

const decodeWorker = (body) => {
    try {
        const workerId = common.tryDecodeId(body.workerId);
        return workerId ? { ...body, workerId } : null;
    } catch (err) {
        throw err;
    }
};

// The body is not used: the last receipt is taken back.
const undoReceiptAction = async (vendorId, id, body, actor) => {
    try {
        return await workAssignmentService.undoReceipt(vendorId, id, actor);
    } catch (err) {
        throw err;
    }
};

// --- Dashboard ----------------------------------------------------------------

// One step card row: a measurement of an order with pieces waiting at the
// step, the next work, and (Out House) the work due back to confirm.
const formatBoardRow = (row, today) => {
    try {
        const { order, set } = row;
        return {
            orderId: common.encodeId(order._id),
            orderNumber: order.orderNumber,
            customerName: order.customer?.name ?? null,
            customerPhone: order.customer?.phoneNumber ?? null,
            deliveryDate: toDay(order.deliveryDate),
            clothTypeId: common.encodeId(set.clothTypeId),
            clothTypeName: set.clothTypeName,
            subTypeId: encodeOrNull(set.subTypeId),
            subTypeName: set.subTypeName,
            setKey: set.setKey,
            setNumber: set.setNumber,
            quantity: set.quantity,
            done: row.done,
            tentative: row.tentative,
            nextWork: { _id: common.encodeId(row.nextWork.workId), name: row.nextWork.name },
            dueBack: row.dueBack.map((a) => formatAssignment(a, today))
        };
    } catch (err) {
        throw err;
    }
};

const getDashboard = async (req, res) => {
    try {
        const result = await workAssignmentService.fetchDashboard(req.vendorId);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const today = todayOf();
        const { readyOrders, steps } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            today,
            limits: WORK_ASSIGNMENT_LIMITS,
            cards: { readyOrders },
            steps: steps.map((step) => ({
                work: formatWorkOption(step.work),
                done: step.done,
                tentative: step.tentative,
                rows: step.rows.map((row) => formatBoardRow(row, today))
            }))
        });
    } catch (error) {
        logger.logException('workAssignmentController: getDashboard - Exception while fetching dashboard', { error });
    }
};

// --- My Work --------------------------------------------------------------------

const getMyWork = async (req, res) => {
    try {
        const result = await workAssignmentService.fetchMyWork(req.vendorId, req.user._id, req.query);
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        const today = todayOf();
        return common.sendSuccess(res, result.statusCode, result.message, {
            assignments: result.meta.assignments.map((a) => formatAssignment(a, today)),
            summary: result.meta.summary,
            pagination: result.meta.pagination,
            limits: WORK_ASSIGNMENT_LIMITS,
            today
        });
    } catch (error) {
        logger.logException('workAssignmentController: getMyWork - Exception while fetching my work', { error });
    }
};

const startMyWork = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, INVALID_ID);
        const result = await workAssignmentService.startMyWork(req.vendorId, id, actorOf(req));
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('workAssignmentController: startMyWork - Exception while starting work', { error });
    }
};

const completeMyWork = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) return common.sendError(res, 400, INVALID_ID);
        const result = await workAssignmentService.completeMyWork(req.vendorId, id, req.body, actorOf(req));
        if (!result.isSuccess) return common.sendError(res, result.statusCode, result.message);
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('workAssignmentController: completeMyWork - Exception while completing work', { error });
    }
};

export default {
    getOrderWork,
    getWorkers,
    getFilterOptions,
    setItemFlow,
    assignWork,
    deliverOrder,
    undoLastDelivery,
    getAssignments,
    getAssignmentById,
    updateAssignment: assignmentAction('updateAssignment', workAssignmentService.updateAssignment),
    giveAssignment: assignmentAction('giveAssignment', workAssignmentService.giveAssignment),
    receiveAssignment: assignmentAction('receiveAssignment', workAssignmentService.receiveAssignment),
    undoReceipt: assignmentAction('undoReceipt', undoReceiptAction),
    cancelAssignment: assignmentAction('cancelAssignment', workAssignmentService.cancelAssignment),
    reassignAssignment: assignmentAction('reassignAssignment', workAssignmentService.reassignAssignment, decodeWorker),
    getDashboard,
    getMyWork,
    startMyWork,
    completeMyWork
};
