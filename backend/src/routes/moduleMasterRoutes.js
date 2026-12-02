import { Router } from 'express';
import moduleMasterController from '../controllers/moduleMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';

const router = Router();

router.get('/get-all-modules', authenticate, authorize('owner'), moduleMasterController.getAllModulesAdmin);
router.get('/get-my-assigned-modules', authenticate, authorize('owner'), moduleMasterController.getMyAssignedModules);

export default router;
