import { Router } from 'express';
import workAssignmentController from '../controllers/workAssignmentController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import {
    assignWorkSchema,
    setItemFlowSchema,
    updateAssignmentSchema,
    giveAssignmentSchema,
    receiveAssignmentSchema,
    cancelAssignmentSchema,
    reassignAssignmentSchema,
    deliverOrderSchema,
    listAssignmentsQuerySchema,
    idParamSchema,
    orderIdParamSchema,
    workIdParamSchema
} from '../middlewares/validations/workAssignmentValidations.js';

// Work Assignment has no feature flags (on for every vendor it is assigned
// to). Every route: logged-in owner or staff + WORK_ASSIGNMENT assigned +
// the user's permission (the owner has every permission):
//   view   - the order's work screen, the assignments list, the dashboard
//   create - give work (assign, reassign)
//   edit   - change work, hand over / receive, a cloth's flow, deliveries
//   delete - cancel work
const MODULE = 'WORK_ASSIGNMENT';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const can = (permission) => [...base, checkPermission(MODULE, permission)];
const idParam = validate(idParamSchema, 'params');
const orderParam = validate(orderIdParamSchema, 'params');

const router = Router();

// --- Reading -------------------------------------------------------------------
router.get('/get-dashboard', ...can('view'), workAssignmentController.getDashboard);
router.get('/get-filter-options', ...can('view'), workAssignmentController.getFilterOptions);
router.get('/get-assignments', ...can('view'), validate(listAssignmentsQuerySchema, 'query'), workAssignmentController.getAssignments);
router.get('/get-assignment/:id', ...can('view'), idParam, workAssignmentController.getAssignmentById);
router.get('/get-order-work/:orderId', ...can('view'), orderParam, workAssignmentController.getOrderWork);
// Workers who do this work (for giving / reassigning it).
router.get(
    '/get-workers/:workId',
    ...base,
    checkPermission.any(MODULE, ['create', 'edit']),
    validate(workIdParamSchema, 'params'),
    workAssignmentController.getWorkers
);

// --- Giving work ----------------------------------------------------------------
router.post('/assign-work/:orderId', ...can('create'), orderParam, validate(assignWorkSchema, 'body'), workAssignmentController.assignWork);
router.patch('/reassign-assignment/:id', ...can('create'), idParam, validate(reassignAssignmentSchema, 'body'), workAssignmentController.reassignAssignment);

// --- Progress ---------------------------------------------------------------------
router.patch('/set-item-flow/:orderId', ...can('edit'), orderParam, validate(setItemFlowSchema, 'body'), workAssignmentController.setItemFlow);
router.put('/update-assignment/:id', ...can('edit'), idParam, validate(updateAssignmentSchema, 'body'), workAssignmentController.updateAssignment);
router.patch('/give-assignment/:id', ...can('edit'), idParam, validate(giveAssignmentSchema, 'body'), workAssignmentController.giveAssignment);
router.patch('/receive-assignment/:id', ...can('edit'), idParam, validate(receiveAssignmentSchema, 'body'), workAssignmentController.receiveAssignment);
router.patch('/undo-receipt/:id', ...can('edit'), idParam, workAssignmentController.undoReceipt);
router.patch('/cancel-assignment/:id', ...can('delete'), idParam, validate(cancelAssignmentSchema, 'body'), workAssignmentController.cancelAssignment);

// --- Handing the order to the customer --------------------------------------------
router.post('/deliver-order/:orderId', ...can('edit'), orderParam, validate(deliverOrderSchema, 'body'), workAssignmentController.deliverOrder);
router.patch('/undo-delivery/:orderId', ...can('edit'), orderParam, workAssignmentController.undoLastDelivery);

export default router;
