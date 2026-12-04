import { Router } from 'express';
import makkhiMasterController, { FEATURE_FLAG } from '../controllers/makkhiMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import storageUpload from '../middlewares/storageUpload.js';
import { IMAGE_CONFIG } from '../services/makkhiMasterService.js';
import { RECORD_IMAGES_HARD_MAX } from '../models/common/recordImages.js';
import { STORAGE_AREAS } from '../constants/storageConstants.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createMakkhiSchema,
    updateMakkhiSchema,
    makkhiIdParamSchema,
    listMakkhisQuerySchema
} from '../middlewares/validations/makkhiMasterValidations.js';

// Every route: logged-in owner or staff + MAKKHI_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
// A position (precedence) in create / update is only taken from a user who
// may reorder - for anyone else the record goes last / keeps its place.
const MODULE = 'MAKKHI_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const positionNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(makkhiIdParamSchema, 'params');
// The images, sent with the form (multipart/form-data): up to this vendor's
// CompanyMaster.numberOfImagesAllowedInMakkhi files in "images". After
// the write checks, so nobody without write access can send a file.
const images = storageUpload({
    area: STORAGE_AREAS.IMAGE,
    fieldName: 'images',
    maxSizeField: IMAGE_CONFIG.maxSizeField,
    maxCount: { field: IMAGE_CONFIG.maxCountField, fallback: IMAGE_CONFIG.defaultMaxCount, hardMax: RECORD_IMAGES_HARD_MAX }
});

const router = Router();

router.get('/get-makkhis', ...read, validate(listMakkhisQuerySchema, 'query'), makkhiMasterController.getMakkhis);
router.get('/get-makkhi-usage', ...read, makkhiMasterController.getMakkhiUsage);
router.get('/get-makkhi/:id', ...read, idParam, makkhiMasterController.getMakkhiById);

router.post('/create-makkhi', ...write('create'), images, positionNeedsReorder, validate(createMakkhiSchema, 'body'), makkhiMasterController.createMakkhi);
router.put('/update-makkhi/:id', ...write('edit'), idParam, images, positionNeedsReorder, validate(updateMakkhiSchema, 'body'), makkhiMasterController.updateMakkhi);
router.patch('/move-makkhi/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), makkhiMasterController.moveMakkhi);
router.patch('/activate-makkhi/:id', ...write('changeStatus'), idParam, makkhiMasterController.activateMakkhi);
router.patch('/deactivate-makkhi/:id', ...write('changeStatus'), idParam, makkhiMasterController.deactivateMakkhi);
router.delete('/delete-makkhi/:id', ...write('delete'), idParam, makkhiMasterController.deleteMakkhi);

export default router;
