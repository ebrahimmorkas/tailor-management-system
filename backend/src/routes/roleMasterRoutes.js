import { Router } from 'express';
import roleMasterController, { FEATURE_FLAG } from '../controllers/roleMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import {
    createRoleSchema,
    updateRoleSchema,
    roleIdParamSchema,
    listRolesQuerySchema
} from '../middlewares/validations/roleMasterValidations.js';

// Every route: logged-in owner or staff + ROLE_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
// Activate / deactivate is part of update-role (status in the body).
const MODULE = 'ROLE_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const idParam = validate(roleIdParamSchema, 'params');

const router = Router();

router.get('/get-roles', ...read, validate(listRolesQuerySchema, 'query'), roleMasterController.getRoles);
router.get('/get-role-usage', ...read, roleMasterController.getRoleUsage);
router.get('/get-assignable-modules', ...read, roleMasterController.getAssignableModules);
router.get('/get-role/:id', ...read, idParam, roleMasterController.getRoleById);
router.get('/get-role-users/:id', ...read, idParam, roleMasterController.getRoleUsers);

router.post('/create-role', ...write('create'), validate(createRoleSchema, 'body'), roleMasterController.createRole);
router.put('/update-role/:id', ...write('edit'), idParam, validate(updateRoleSchema, 'body'), roleMasterController.updateRole);
// Soft delete; the role is taken off its users.
router.delete('/delete-role/:id', ...write('delete'), idParam, roleMasterController.deleteRole);

export default router;
