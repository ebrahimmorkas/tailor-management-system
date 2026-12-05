import { Router } from 'express';
import designationMasterController, { FEATURE_FLAG } from '../controllers/designationMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createDesignationSchema,
    updateDesignationSchema,
    designationIdParamSchema,
    listDesignationsQuerySchema
} from '../middlewares/validations/designationMasterValidations.js';

// Every route: logged-in owner or staff + DESIGNATION_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission; staff get
//           theirs through Role Master / extra modules)
// A position (precedence) in create / update is only taken from a user who
// may reorder - for anyone else the record goes last / keeps its place.
const MODULE = 'DESIGNATION_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const positionNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(designationIdParamSchema, 'params');

const router = Router();

router.get('/get-designations', ...read, validate(listDesignationsQuerySchema, 'query'), designationMasterController.getDesignations);
router.get('/get-designation-usage', ...read, designationMasterController.getDesignationUsage);
router.get('/get-designation/:id', ...read, idParam, designationMasterController.getDesignationById);
// Who holds it - shown before deactivating / deleting.
router.get('/get-designation-users/:id', ...read, idParam, designationMasterController.getDesignationUsers);

router.post('/create-designation', ...write('create'), positionNeedsReorder, validate(createDesignationSchema, 'body'), designationMasterController.createDesignation);
router.put('/update-designation/:id', ...write('edit'), idParam, positionNeedsReorder, validate(updateDesignationSchema, 'body'), designationMasterController.updateDesignation);
router.patch('/move-designation/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), designationMasterController.moveDesignation);
router.patch('/activate-designation/:id', ...write('changeStatus'), idParam, designationMasterController.activateDesignation);
// Users keep it (shown as inactive).
router.patch('/deactivate-designation/:id', ...write('changeStatus'), idParam, designationMasterController.deactivateDesignation);
// Soft delete; it is taken off every user who had it.
router.delete('/delete-designation/:id', ...write('delete'), idParam, designationMasterController.deleteDesignation);

export default router;
