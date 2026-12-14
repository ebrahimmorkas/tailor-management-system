import { Router } from 'express';
import workMasterController, { FEATURE_FLAG } from '../controllers/workMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createWorkSchema,
    updateWorkSchema,
    workIdParamSchema,
    listWorksQuerySchema
} from '../middlewares/validations/workMasterValidations.js';

// Every route: logged-in owner or staff + WORK_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
// A precedence in create / update is only taken from a user who may reorder -
// for anyone else the work goes last / keeps its place.
const MODULE = 'WORK_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const precedenceNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(workIdParamSchema, 'params');

const router = Router();

router.get('/get-works', ...read, validate(listWorksQuerySchema, 'query'), workMasterController.getWorks);
router.get('/get-work-usage', ...read, workMasterController.getWorkUsage);
router.get('/get-work/:id', ...read, idParam, workMasterController.getWorkById);
// Who has it - shown before deactivating / deleting.
router.get('/get-work-users/:id', ...read, idParam, workMasterController.getWorkUsers);

router.post('/create-work', ...write('create'), precedenceNeedsReorder, validate(createWorkSchema, 'body'), workMasterController.createWork);
router.put('/update-work/:id', ...write('edit'), idParam, precedenceNeedsReorder, validate(updateWorkSchema, 'body'), workMasterController.updateWork);
router.patch('/move-work/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), workMasterController.moveWork);
router.patch('/activate-work/:id', ...write('changeStatus'), idParam, workMasterController.activateWork);
// Users keep it (shown as inactive).
router.patch('/deactivate-work/:id', ...write('changeStatus'), idParam, workMasterController.deactivateWork);
// Soft delete; the works below it move up one and it is taken off every user who had it.
router.delete('/delete-work/:id', ...write('delete'), idParam, workMasterController.deleteWork);

export default router;
