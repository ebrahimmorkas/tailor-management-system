import { Router } from 'express';
import roleMasterController, { FEATURE_FLAG } from '../controllers/roleMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import validate from '../middlewares/validate.js';
import {
    createRoleSchema,
    updateRoleSchema,
    roleIdParamSchema,
    listRolesQuerySchema
} from '../middlewares/validations/roleMasterValidations.js';

// Every route: logged-in owner + ROLE_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only vendor)
//   write - WebsiteMaster AND CompanyMaster flag on
// Activate / deactivate is part of update-role (status in the body).
const base = [authenticate, authorize('owner'), checkModuleAssigned('ROLE_MASTER')];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read')];
const write = [...base, checkFeatureAccess(FEATURE_FLAG, 'write')];
const idParam = validate(roleIdParamSchema, 'params');

const router = Router();

router.get('/get-roles', ...read, validate(listRolesQuerySchema, 'query'), roleMasterController.getRoles);
router.get('/get-role-usage', ...read, roleMasterController.getRoleUsage);
router.get('/get-assignable-modules', ...read, roleMasterController.getAssignableModules);
router.get('/get-role/:id', ...read, idParam, roleMasterController.getRoleById);
router.get('/get-role-users/:id', ...read, idParam, roleMasterController.getRoleUsers);

router.post('/create-role', ...write, validate(createRoleSchema, 'body'), roleMasterController.createRole);
router.put('/update-role/:id', ...write, idParam, validate(updateRoleSchema, 'body'), roleMasterController.updateRole);
// Soft delete; the role is taken off its users.
router.delete('/delete-role/:id', ...write, idParam, roleMasterController.deleteRole);

export default router;
