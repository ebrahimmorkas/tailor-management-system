import { Router } from 'express';
import fabricMasterController, { FEATURE_FLAG } from '../controllers/fabricMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import storageUpload from '../middlewares/storageUpload.js';
import { IMAGE_CONFIG } from '../services/fabricMasterService.js';
import { RECORD_IMAGES_HARD_MAX } from '../models/common/recordImages.js';
import { STORAGE_AREAS } from '../constants/storageConstants.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createFabricSchema,
    updateFabricSchema,
    fabricIdParamSchema,
    listFabricsQuerySchema
} from '../middlewares/validations/fabricMasterValidations.js';

// Every route: logged-in owner or staff + FABRIC_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor - fetch only) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
// A position (precedence) in create / update is only taken from a user who
// may reorder - for anyone else the record goes last / keeps its place.
const MODULE = 'FABRIC_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const positionNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(fabricIdParamSchema, 'params');
// The images, sent with the form (multipart/form-data): up to this vendor's
// CompanyMaster.numberOfImagesAllowedInFabricMaster files in "images". After
// the write checks, so nobody without write access can send a file.
const images = storageUpload({
    area: STORAGE_AREAS.IMAGE,
    fieldName: 'images',
    maxSizeField: IMAGE_CONFIG.maxSizeField,
    maxCount: { field: IMAGE_CONFIG.maxCountField, fallback: IMAGE_CONFIG.defaultMaxCount, hardMax: RECORD_IMAGES_HARD_MAX }
});

const router = Router();

router.get('/get-fabrics', ...read, validate(listFabricsQuerySchema, 'query'), fabricMasterController.getFabrics);
router.get('/get-fabric-usage', ...read, fabricMasterController.getFabricUsage);
router.get('/get-fabric/:id', ...read, idParam, fabricMasterController.getFabricById);

router.post('/create-fabric', ...write('create'), images, positionNeedsReorder, validate(createFabricSchema, 'body'), fabricMasterController.createFabric);
router.put('/update-fabric/:id', ...write('edit'), idParam, images, positionNeedsReorder, validate(updateFabricSchema, 'body'), fabricMasterController.updateFabric);
router.patch('/move-fabric/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), fabricMasterController.moveFabric);
router.patch('/activate-fabric/:id', ...write('changeStatus'), idParam, fabricMasterController.activateFabric);
router.patch('/deactivate-fabric/:id', ...write('changeStatus'), idParam, fabricMasterController.deactivateFabric);
router.delete('/delete-fabric/:id', ...write('delete'), idParam, fabricMasterController.deleteFabric);

export default router;
