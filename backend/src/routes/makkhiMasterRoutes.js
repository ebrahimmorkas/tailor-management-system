import { Router } from 'express';
import makkhiMasterController, { FEATURE_FLAG } from '../controllers/makkhiMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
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

// Every route: logged-in owner + MAKKHI_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only vendor)
//   write - WebsiteMaster AND CompanyMaster flag on
const base = [authenticate, authorize('owner'), checkModuleAssigned('MAKKHI_MASTER')];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read')];
const write = [...base, checkFeatureAccess(FEATURE_FLAG, 'write')];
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

router.post('/create-makkhi', ...write, images, validate(createMakkhiSchema, 'body'), makkhiMasterController.createMakkhi);
router.put('/update-makkhi/:id', ...write, idParam, images, validate(updateMakkhiSchema, 'body'), makkhiMasterController.updateMakkhi);
router.patch('/move-makkhi/:id', ...write, idParam, validate(moveBodySchema, 'body'), makkhiMasterController.moveMakkhi);
router.patch('/activate-makkhi/:id', ...write, idParam, makkhiMasterController.activateMakkhi);
router.patch('/deactivate-makkhi/:id', ...write, idParam, makkhiMasterController.deactivateMakkhi);
router.delete('/delete-makkhi/:id', ...write, idParam, makkhiMasterController.deleteMakkhi);

export default router;
