import { Router } from 'express';
import usersController from '../controllers/usersController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import {
    createUserSchema,
    updateUserSchema,
    userIdParamSchema,
    bulkUserIdsSchema,
    listUsersQuerySchema
} from '../middlewares/validations/usersValidations.js';

// Every route: logged-in owner or staff + USERS module assigned + the user's
// permission for the operation (the owner has every permission).
//   read  - always (staff users can be listed whatever the feature flags say)
//   write - Role Master switched on in WebsiteMaster AND CompanyMaster: users
//           without roles make no sense
const MODULE = 'USERS';
const WRITE_FLAG = 'isRoleMasterFeatureOn';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(WRITE_FLAG, 'write'), checkPermission(MODULE, permission)];
const idParam = validate(userIdParamSchema, 'params');
const bulkIds = validate(bulkUserIdsSchema, 'body');

const router = Router();

router.get('/get-users', ...read, validate(listUsersQuerySchema, 'query'), usersController.getUsers);
router.get('/get-user-usage', ...read, usersController.getUserUsage);
router.get('/get-user/:id', ...read, idParam, usersController.getUserById);
// Roles, modules, limits and what the signed-in user may give - for the form
// and the role filter (read-only users see the form in view mode).
router.get('/get-user-form-options', ...read, usersController.getUserFormOptions);

router.post('/create-user', ...write('create'), validate(createUserSchema, 'body'), usersController.createUser);
router.put('/update-user/:id', ...write('edit'), idParam, validate(updateUserSchema, 'body'), usersController.updateUser);
router.patch('/activate-user/:id', ...write('changeStatus'), idParam, usersController.activateUser);
router.patch('/deactivate-user/:id', ...write('changeStatus'), idParam, usersController.deactivateUser);
// Soft delete; the user's sessions end.
router.delete('/delete-user/:id', ...write('delete'), idParam, usersController.deleteUser);

router.patch('/bulk-activate-users', ...write('changeStatus'), bulkIds, usersController.bulkActivateUsers);
router.patch('/bulk-deactivate-users', ...write('changeStatus'), bulkIds, usersController.bulkDeactivateUsers);
router.post('/bulk-delete-users', ...write('delete'), bulkIds, usersController.bulkDeleteUsers);

export default router;
