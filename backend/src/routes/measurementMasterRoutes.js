import { Router } from 'express';
import measurementMasterController from '../controllers/measurementMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import validate from '../middlewares/validate.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createMeasurementSchema,
    updateMeasurementSchema,
    measurementIdParamSchema,
    listMeasurementsQuerySchema
} from '../middlewares/validations/measurementMasterValidations.js';

const FEATURE_FLAG = 'isMeasurementMasterFeatureOn';

// Every route: logged-in owner + MEASUREMENT_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only vendor)
//   write - WebsiteMaster AND CompanyMaster flag on
const base = [authenticate, authorize('owner'), checkModuleAssigned('MEASUREMENT_MASTER')];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read')];
const write = [...base, checkFeatureAccess(FEATURE_FLAG, 'write')];
const idParam = validate(measurementIdParamSchema, 'params');

const router = Router();

router.get('/get-measurements', ...read, validate(listMeasurementsQuerySchema, 'query'), measurementMasterController.getMeasurements);
router.get('/get-measurement-usage', ...read, measurementMasterController.getMeasurementUsage);
router.get('/get-measurement/:id', ...read, idParam, measurementMasterController.getMeasurementById);

router.post('/create-measurement', ...write, validate(createMeasurementSchema, 'body'), measurementMasterController.createMeasurement);
router.put('/update-measurement/:id', ...write, idParam, validate(updateMeasurementSchema, 'body'), measurementMasterController.updateMeasurement);
router.patch('/move-measurement/:id', ...write, idParam, validate(moveBodySchema, 'body'), measurementMasterController.moveMeasurement);
router.patch('/activate-measurement/:id', ...write, idParam, measurementMasterController.activateMeasurement);
router.patch('/deactivate-measurement/:id', ...write, idParam, measurementMasterController.deactivateMeasurement);
router.delete('/delete-measurement/:id', ...write, idParam, measurementMasterController.deleteMeasurement);

export default router;
