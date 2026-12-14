import { Router } from 'express';
import workAssignmentController from '../controllers/workAssignmentController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import validate from '../middlewares/validate.js';
import { completeMyWorkSchema, idParamSchema, myWorkQuerySchema } from '../middlewares/validations/workAssignmentValidations.js';

// A worker's own IN-HOUSE work: open to every signed-in user of a vendor
// that has MY_WORK assigned (no role permission - everyone sees only their
// own work). Out-house work is recorded by the portal (Work Assignment).
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned('MY_WORK')];
const idParam = validate(idParamSchema, 'params');

const router = Router();

router.get('/get-my-work', ...base, validate(myWorkQuerySchema, 'query'), workAssignmentController.getMyWork);
router.patch('/start/:id', ...base, idParam, workAssignmentController.startMyWork);
router.patch('/complete/:id', ...base, idParam, validate(completeMyWorkSchema, 'body'), workAssignmentController.completeMyWork);

export default router;
