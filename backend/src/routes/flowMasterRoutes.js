import { Router } from 'express';
import flowMasterController, { FEATURE_FLAG } from '../controllers/flowMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createFlowSchema,
    updateFlowSchema,
    flowIdParamSchema,
    listFlowsQuerySchema
} from '../middlewares/validations/flowMasterValidations.js';

// Every route: logged-in owner or staff + FLOW_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
// A precedence in create / update is only taken from a user who
// may reorder - for anyone else the flow goes last / keeps its place.
// Changing the default flow counts as 'edit'.
const MODULE = 'FLOW_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const precedenceNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(flowIdParamSchema, 'params');

const router = Router();

router.get('/get-flows', ...read, validate(listFlowsQuerySchema, 'query'), flowMasterController.getFlows);
router.get('/get-flow-usage', ...read, flowMasterController.getFlowUsage);
router.get('/get-flow/:id', ...read, idParam, flowMasterController.getFlowById);

// The works a step can be (Work Master) - for the flow form, with Flow
// Master create / edit alone (no Work Master permission needed).
router.get(
    '/get-work-options',
    ...base,
    checkFeatureAccess(FEATURE_FLAG, 'write'),
    checkPermission.any(MODULE, ['create', 'edit']),
    flowMasterController.getWorkOptions
);

router.post('/create-flow', ...write('create'), precedenceNeedsReorder, validate(createFlowSchema, 'body'), flowMasterController.createFlow);
router.put('/update-flow/:id', ...write('edit'), idParam, precedenceNeedsReorder, validate(updateFlowSchema, 'body'), flowMasterController.updateFlow);
router.patch('/set-default-flow/:id', ...write('edit'), idParam, flowMasterController.setDefaultFlow);
router.patch('/move-flow/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), flowMasterController.moveFlow);
router.patch('/activate-flow/:id', ...write('changeStatus'), idParam, flowMasterController.activateFlow);
router.patch('/deactivate-flow/:id', ...write('changeStatus'), idParam, flowMasterController.deactivateFlow);
router.delete('/delete-flow/:id', ...write('delete'), idParam, flowMasterController.deleteFlow);

export default router;
