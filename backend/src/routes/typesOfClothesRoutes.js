import { Router } from 'express';
import clothTypeController, { TYPES_FLAG, SUB_TYPES_FLAG } from '../controllers/clothTypeController.js';
import clothSubTypeController from '../controllers/clothSubTypeController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createClothTypeSchema,
    updateClothTypeSchema,
    clothIdParamSchema,
    listClothTypesQuerySchema,
    createClothSubTypeSchema,
    updateClothSubTypeSchema,
    listClothSubTypesQuerySchema,
    clothSubTypeUsageQuerySchema
} from '../middlewares/validations/typesOfClothesValidations.js';

// Every route: logged-in owner or staff + TYPES_OF_CLOTHES module assigned,
// and the user's permission for the operation (view to read; the owner has
// every permission) - one set of permissions covers types and sub types.
// Types:
//   read  - WebsiteMaster main switch on (vendor's may be off: read-only)
//   write - main switch on in WebsiteMaster AND CompanyMaster
// Sub types additionally need the sub switch:
//   read  - WebsiteMaster main + sub switch on
//   write - main + sub switch on in both masters (vendor's main switch off =
//           sub types are read-only too)
// A precedence in create / update is only taken from a user who
// may reorder - for anyone else the record goes last / keeps its place.
const MODULE = 'TYPES_OF_CLOTHES';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const can = (permission) => checkPermission(MODULE, permission);
const readTypes = [...base, checkFeatureAccess(TYPES_FLAG, 'read'), can('view')];
const writeTypesBase = [...base, checkFeatureAccess(TYPES_FLAG, 'write')];
const writeTypes = (permission) => [...writeTypesBase, can(permission)];
const readSubTypes = [...readTypes, checkFeatureAccess(SUB_TYPES_FLAG, 'read')];
const writeSubTypes = (permission) => [...writeTypesBase, checkFeatureAccess(SUB_TYPES_FLAG, 'write'), can(permission)];
const precedenceNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(clothIdParamSchema, 'params');
const moveBody = validate(moveBodySchema, 'body');

const router = Router();

// Types
router.get('/get-types', ...readTypes, validate(listClothTypesQuerySchema, 'query'), clothTypeController.getTypes);
router.get('/get-type-usage', ...readTypes, clothTypeController.getTypeUsage);
// The vendor's works, for the type form's "works not needed" choice.
router.get('/get-work-options', ...readTypes, clothTypeController.getWorkOptions);
router.get('/get-type/:id', ...readTypes, idParam, clothTypeController.getTypeById);

router.post('/create-type', ...writeTypes('create'), precedenceNeedsReorder, validate(createClothTypeSchema, 'body'), clothTypeController.createType);
router.put('/update-type/:id', ...writeTypes('edit'), idParam, precedenceNeedsReorder, validate(updateClothTypeSchema, 'body'), clothTypeController.updateType);
router.patch('/move-type/:id', ...writeTypes('reorder'), idParam, moveBody, clothTypeController.moveType);
router.patch('/activate-type/:id', ...writeTypes('changeStatus'), idParam, clothTypeController.activateType);
router.patch('/deactivate-type/:id', ...writeTypes('changeStatus'), idParam, clothTypeController.deactivateType);
// Also deletes the type's sub types.
router.delete('/delete-type/:id', ...writeTypes('delete'), idParam, clothTypeController.deleteType);

// Sub types
router.get('/get-sub-types', ...readSubTypes, validate(listClothSubTypesQuerySchema, 'query'), clothSubTypeController.getSubTypes);
router.get('/get-sub-type-usage', ...readSubTypes, validate(clothSubTypeUsageQuerySchema, 'query'), clothSubTypeController.getSubTypeUsage);
router.get('/get-sub-type/:id', ...readSubTypes, idParam, clothSubTypeController.getSubTypeById);

router.post('/create-sub-type', ...writeSubTypes('create'), precedenceNeedsReorder, validate(createClothSubTypeSchema, 'body'), clothSubTypeController.createSubType);
router.put('/update-sub-type/:id', ...writeSubTypes('edit'), idParam, precedenceNeedsReorder, validate(updateClothSubTypeSchema, 'body'), clothSubTypeController.updateSubType);
router.patch('/move-sub-type/:id', ...writeSubTypes('reorder'), idParam, moveBody, clothSubTypeController.moveSubType);
router.patch('/activate-sub-type/:id', ...writeSubTypes('changeStatus'), idParam, clothSubTypeController.activateSubType);
router.patch('/deactivate-sub-type/:id', ...writeSubTypes('changeStatus'), idParam, clothSubTypeController.deactivateSubType);
router.delete('/delete-sub-type/:id', ...writeSubTypes('delete'), idParam, clothSubTypeController.deleteSubType);

export default router;
