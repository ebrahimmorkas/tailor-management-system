import { Router } from 'express';
import clothTypeController, { TYPES_FLAG, SUB_TYPES_FLAG } from '../controllers/clothTypeController.js';
import clothSubTypeController from '../controllers/clothSubTypeController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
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

// Every route: logged-in owner + TYPES_OF_CLOTHES module assigned.
// Types:
//   read  - WebsiteMaster main switch on (vendor's may be off: read-only)
//   write - main switch on in WebsiteMaster AND CompanyMaster
// Sub types additionally need the sub switch:
//   read  - WebsiteMaster main + sub switch on
//   write - main + sub switch on in both masters (vendor's main switch off =
//           sub types are read-only too)
const base = [authenticate, authorize('owner'), checkModuleAssigned('TYPES_OF_CLOTHES')];
const readTypes = [...base, checkFeatureAccess(TYPES_FLAG, 'read')];
const writeTypes = [...base, checkFeatureAccess(TYPES_FLAG, 'write')];
const readSubTypes = [...readTypes, checkFeatureAccess(SUB_TYPES_FLAG, 'read')];
const writeSubTypes = [...writeTypes, checkFeatureAccess(SUB_TYPES_FLAG, 'write')];
const idParam = validate(clothIdParamSchema, 'params');
const moveBody = validate(moveBodySchema, 'body');

const router = Router();

// Types
router.get('/get-types', ...readTypes, validate(listClothTypesQuerySchema, 'query'), clothTypeController.getTypes);
router.get('/get-type-usage', ...readTypes, clothTypeController.getTypeUsage);
router.get('/get-type/:id', ...readTypes, idParam, clothTypeController.getTypeById);

router.post('/create-type', ...writeTypes, validate(createClothTypeSchema, 'body'), clothTypeController.createType);
router.put('/update-type/:id', ...writeTypes, idParam, validate(updateClothTypeSchema, 'body'), clothTypeController.updateType);
router.patch('/move-type/:id', ...writeTypes, idParam, moveBody, clothTypeController.moveType);
router.patch('/activate-type/:id', ...writeTypes, idParam, clothTypeController.activateType);
router.patch('/deactivate-type/:id', ...writeTypes, idParam, clothTypeController.deactivateType);
// Also deletes the type's sub types.
router.delete('/delete-type/:id', ...writeTypes, idParam, clothTypeController.deleteType);

// Sub types
router.get('/get-sub-types', ...readSubTypes, validate(listClothSubTypesQuerySchema, 'query'), clothSubTypeController.getSubTypes);
router.get('/get-sub-type-usage', ...readSubTypes, validate(clothSubTypeUsageQuerySchema, 'query'), clothSubTypeController.getSubTypeUsage);
router.get('/get-sub-type/:id', ...readSubTypes, idParam, clothSubTypeController.getSubTypeById);

router.post('/create-sub-type', ...writeSubTypes, validate(createClothSubTypeSchema, 'body'), clothSubTypeController.createSubType);
router.put('/update-sub-type/:id', ...writeSubTypes, idParam, validate(updateClothSubTypeSchema, 'body'), clothSubTypeController.updateSubType);
router.patch('/move-sub-type/:id', ...writeSubTypes, idParam, moveBody, clothSubTypeController.moveSubType);
router.patch('/activate-sub-type/:id', ...writeSubTypes, idParam, clothSubTypeController.activateSubType);
router.patch('/deactivate-sub-type/:id', ...writeSubTypes, idParam, clothSubTypeController.deactivateSubType);
router.delete('/delete-sub-type/:id', ...writeSubTypes, idParam, clothSubTypeController.deleteSubType);

export default router;
