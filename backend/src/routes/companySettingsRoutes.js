import { Router } from 'express';
import companySettingsController from '../controllers/companySettingsController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import { billNumberSettingsSchema } from '../middlewares/validations/companySettingsValidations.js';

// The vendor's own settings: logged-in owner or staff + COMPANY_SETTINGS
// module + the user's permission (view to read, edit to change).
const MODULE = 'COMPANY_SETTINGS';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];

const router = Router();

router.get('/get-bill-number-settings', ...base, checkPermission(MODULE, 'view'), companySettingsController.getBillNumberSettings);
router.put('/update-bill-number-settings', ...base, checkPermission(MODULE, 'edit'), validate(billNumberSettingsSchema, 'body'), companySettingsController.updateBillNumberSettings);

export default router;
