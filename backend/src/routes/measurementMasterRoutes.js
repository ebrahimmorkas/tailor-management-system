import { Router } from 'express';
import measurementMasterController, { FEATURE_FLAG } from '../controllers/measurementMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import storageUpload from '../middlewares/storageUpload.js';
import { IMAGE_CONFIG } from '../services/measurementMasterService.js';
import { RECORD_IMAGES_HARD_MAX } from '../models/common/recordImages.js';
import { STORAGE_AREAS } from '../constants/storageConstants.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createMeasurementSchema,
    updateMeasurementSchema,
    measurementIdParamSchema,
    listMeasurementsQuerySchema
} from '../middlewares/validations/measurementMasterValidations.js';

// Every route: logged-in owner or staff + MEASUREMENT_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
// A position (precedence) in create / update is only taken from a user who
// may reorder - for anyone else the record goes last / keeps its place.
const MODULE = 'MEASUREMENT_MASTER';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const positionNeedsReorder = checkPermission.stripFieldsWithout(MODULE, 'reorder', ['precedence']);
const idParam = validate(measurementIdParamSchema, 'params');
// The images, sent with the form (multipart/form-data): up to this vendor's
// CompanyMaster.numberOfImagesAllowedInMeasurement files in "images". After
// the write checks, so nobody without write access can send a file.
const images = storageUpload({
    area: STORAGE_AREAS.IMAGE,
    fieldName: 'images',
    maxSizeField: IMAGE_CONFIG.maxSizeField,
    maxCount: { field: IMAGE_CONFIG.maxCountField, fallback: IMAGE_CONFIG.defaultMaxCount, hardMax: RECORD_IMAGES_HARD_MAX }
});

const router = Router();

router.get('/get-measurements', ...read, validate(listMeasurementsQuerySchema, 'query'), measurementMasterController.getMeasurements);
router.get('/get-measurement-usage', ...read, measurementMasterController.getMeasurementUsage);
router.get('/get-measurement/:id', ...read, idParam, measurementMasterController.getMeasurementById);

router.post('/create-measurement', ...write('create'), images, positionNeedsReorder, validate(createMeasurementSchema, 'body'), measurementMasterController.createMeasurement);
router.put('/update-measurement/:id', ...write('edit'), idParam, images, positionNeedsReorder, validate(updateMeasurementSchema, 'body'), measurementMasterController.updateMeasurement);
router.patch('/move-measurement/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), measurementMasterController.moveMeasurement);
router.patch('/activate-measurement/:id', ...write('changeStatus'), idParam, measurementMasterController.activateMeasurement);
router.patch('/deactivate-measurement/:id', ...write('changeStatus'), idParam, measurementMasterController.deactivateMeasurement);
router.delete('/delete-measurement/:id', ...write('delete'), idParam, measurementMasterController.deleteMeasurement);

export default router;
