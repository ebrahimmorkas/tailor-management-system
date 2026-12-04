import { Router } from 'express';
import measurementMasterController from '../controllers/measurementMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createMeasurementSchema,
    updateMeasurementSchema,
    measurementIdParamSchema,
    listMeasurementsQuerySchema
} from '../middlewares/validations/measurementMasterValidations.js';

const FEATURE_FLAG = 'isMeasurementMasterFeatureOn';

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

const router = Router();

router.get('/get-measurements', ...read, validate(listMeasurementsQuerySchema, 'query'), measurementMasterController.getMeasurements);
router.get('/get-measurement-usage', ...read, measurementMasterController.getMeasurementUsage);
router.get('/get-measurement/:id', ...read, idParam, measurementMasterController.getMeasurementById);

router.post('/create-measurement', ...write('create'), positionNeedsReorder, validate(createMeasurementSchema, 'body'), measurementMasterController.createMeasurement);
router.put('/update-measurement/:id', ...write('edit'), idParam, positionNeedsReorder, validate(updateMeasurementSchema, 'body'), measurementMasterController.updateMeasurement);
router.patch('/move-measurement/:id', ...write('reorder'), idParam, validate(moveBodySchema, 'body'), measurementMasterController.moveMeasurement);
router.patch('/activate-measurement/:id', ...write('changeStatus'), idParam, measurementMasterController.activateMeasurement);
router.patch('/deactivate-measurement/:id', ...write('changeStatus'), idParam, measurementMasterController.deactivateMeasurement);
router.delete('/delete-measurement/:id', ...write('delete'), idParam, measurementMasterController.deleteMeasurement);

export default router;
