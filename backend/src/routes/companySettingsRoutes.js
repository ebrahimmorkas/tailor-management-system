import { Router } from 'express';
import companySettingsController from '../controllers/companySettingsController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import validate from '../middlewares/validate.js';
import { billNumberSettingsSchema } from '../middlewares/validations/companySettingsValidations.js';

// The vendor's own settings: logged-in owner + COMPANY_SETTINGS module.
const base = [authenticate, authorize('owner'), checkModuleAssigned('COMPANY_SETTINGS')];

const router = Router();

router.get('/get-bill-number-settings', ...base, companySettingsController.getBillNumberSettings);
router.put('/update-bill-number-settings', ...base, validate(billNumberSettingsSchema, 'body'), companySettingsController.updateBillNumberSettings);

export default router;
