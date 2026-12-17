import { Router } from 'express';
import workAssignmentController from '../controllers/workAssignmentController.js';
import myDashboardController from '../controllers/myDashboardController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import validate from '../middlewares/validate.js';
import { completeMyWorkSchema, idParamSchema, myWorkQuerySchema } from '../middlewares/validations/workAssignmentValidations.js';

// A worker's own work: open to every signed-in user of a vendor that has
// MY_WORK assigned (no role permission - everyone sees only their own work).
// The dashboard and the details cover in-house and out-house work; only
// in-house work can be started / completed here - out-house work is recorded
// by the shop (Work Assignment).
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned('MY_WORK')];
const idParam = validate(idParamSchema, 'params');

const router = Router();

router.get('/get-my-dashboard', ...base, myDashboardController.getMyDashboard);
router.get('/get-my-work-details/:id', ...base, idParam, myDashboardController.getMyWorkDetails);
router.get('/get-my-work', ...base, validate(myWorkQuerySchema, 'query'), workAssignmentController.getMyWork);
router.patch('/start/:id', ...base, idParam, workAssignmentController.startMyWork);
router.patch('/complete/:id', ...base, idParam, validate(completeMyWorkSchema, 'body'), workAssignmentController.completeMyWork);

export default router;
