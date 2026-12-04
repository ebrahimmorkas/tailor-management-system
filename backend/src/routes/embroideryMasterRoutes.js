import { Router } from 'express';
import embroideryMasterController, { FEATURE_FLAG } from '../controllers/embroideryMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import storageUpload from '../middlewares/storageUpload.js';
import { IMAGE_CONFIG } from '../services/embroideryMasterService.js';
import { RECORD_IMAGES_HARD_MAX } from '../models/common/recordImages.js';
import { STORAGE_AREAS } from '../constants/storageConstants.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createEmbroiderySchema,
    updateEmbroiderySchema,
    embroideryIdParamSchema,
    listEmbroideriesQuerySchema
} from '../middlewares/validations/embroideryMasterValidations.js';

// Every route: logged-in owner or staff + EMBROIDERY_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
// A position (precedence) in create / update is only taken from a user who
// may reorder - for anyone else the record goes last / keeps its place.
const MODULE = 'EMBROIDERY_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const positionNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(embroideryIdParamSchema, 'params');
// The images, sent with the form (multipart/form-data): up to this vendor's
// CompanyMaster.numberOfImagesAllowedInEmbroidery files in "images". After
// the write checks, so nobody without write access can send a file.
const images = storageUpload({
    area: STORAGE_AREAS.IMAGE,
    fieldName: 'images',
    maxSizeField: IMAGE_CONFIG.maxSizeField,
    maxCount: { field: IMAGE_CONFIG.maxCountField, fallback: IMAGE_CONFIG.defaultMaxCount, hardMax: RECORD_IMAGES_HARD_MAX }
});

const router = Router();

router.get('/get-embroideries', ...read, validate(listEmbroideriesQuerySchema, 'query'), embroideryMasterController.getEmbroideries);
router.get('/get-embroidery-usage', ...read, embroideryMasterController.getEmbroideryUsage);
router.get('/get-embroidery/:id', ...read, idParam, embroideryMasterController.getEmbroideryById);

router.post('/create-embroidery', ...write('create'), images, positionNeedsReorder, validate(createEmbroiderySchema, 'body'), embroideryMasterController.createEmbroidery);
router.put('/update-embroidery/:id', ...write('edit'), idParam, images, positionNeedsReorder, validate(updateEmbroiderySchema, 'body'), embroideryMasterController.updateEmbroidery);
router.patch('/move-embroidery/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), embroideryMasterController.moveEmbroidery);
router.patch('/activate-embroidery/:id', ...write('changeStatus'), idParam, embroideryMasterController.activateEmbroidery);
router.patch('/deactivate-embroidery/:id', ...write('changeStatus'), idParam, embroideryMasterController.deactivateEmbroidery);
router.delete('/delete-embroidery/:id', ...write('delete'), idParam, embroideryMasterController.deleteEmbroidery);

export default router;
