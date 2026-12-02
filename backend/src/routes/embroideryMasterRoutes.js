import { Router } from 'express';
import embroideryMasterController, { FEATURE_FLAG } from '../controllers/embroideryMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import validate from '../middlewares/validate.js';
import { moveBodySchema } from '../middlewares/validations/common/precedenceValidations.js';
import {
    createEmbroiderySchema,
    updateEmbroiderySchema,
    embroideryIdParamSchema,
    listEmbroideriesQuerySchema
} from '../middlewares/validations/embroideryMasterValidations.js';

// Every route: logged-in owner + EMBROIDERY_MASTER module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only vendor)
//   write - WebsiteMaster AND CompanyMaster flag on
const base = [authenticate, authorize('owner'), checkModuleAssigned('EMBROIDERY_MASTER')];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read')];
const write = [...base, checkFeatureAccess(FEATURE_FLAG, 'write')];
const idParam = validate(embroideryIdParamSchema, 'params');

const router = Router();

router.get('/get-embroideries', ...read, validate(listEmbroideriesQuerySchema, 'query'), embroideryMasterController.getEmbroideries);
router.get('/get-embroidery-usage', ...read, embroideryMasterController.getEmbroideryUsage);
router.get('/get-embroidery/:id', ...read, idParam, embroideryMasterController.getEmbroideryById);

router.post('/create-embroidery', ...write, validate(createEmbroiderySchema, 'body'), embroideryMasterController.createEmbroidery);
router.put('/update-embroidery/:id', ...write, idParam, validate(updateEmbroiderySchema, 'body'), embroideryMasterController.updateEmbroidery);
router.patch('/move-embroidery/:id', ...write, idParam, validate(moveBodySchema, 'body'), embroideryMasterController.moveEmbroidery);
router.patch('/activate-embroidery/:id', ...write, idParam, embroideryMasterController.activateEmbroidery);
router.patch('/deactivate-embroidery/:id', ...write, idParam, embroideryMasterController.deactivateEmbroidery);
router.delete('/delete-embroidery/:id', ...write, idParam, embroideryMasterController.deleteEmbroidery);

export default router;
