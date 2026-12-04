import { Router } from 'express';
import moduleMasterController from '../controllers/moduleMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';

const router = Router();

router.get('/get-all-modules', authenticate, authorize('owner'), moduleMasterController.getAllModulesAdmin);
// The sidebar of the signed-in owner / staff user: modules they can open, and
// what they may do in each.
router.get('/get-my-assigned-modules', authenticate, authorize('owner', 'staff'), moduleMasterController.getMyAssignedModules);

export default router;
