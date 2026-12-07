import { Router } from 'express';
import companySettingsController from '../controllers/companySettingsController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import { billNumberSettingsSchema, orderNumberSettingsSchema, moduleDisplayNamesSchema, fabricRollSizesSchema } from '../middlewares/validations/companySettingsValidations.js';

// The vendor's own settings: logged-in owner or staff + COMPANY_SETTINGS
// module + the user's permission (view to read, edit to change).
const MODULE = 'COMPANY_SETTINGS';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];

const router = Router();

router.get('/get-bill-number-settings', ...base, checkPermission(MODULE, 'view'), companySettingsController.getBillNumberSettings);
router.put('/update-bill-number-settings', ...base, checkPermission(MODULE, 'edit'), validate(billNumberSettingsSchema, 'body'), companySettingsController.updateBillNumberSettings);

// Order numbers - only while the vendor has the Orders module.
router.get('/get-order-number-settings', ...base, checkModuleAssigned('ORDERS'), checkPermission(MODULE, 'view'), companySettingsController.getOrderNumberSettings);
router.put('/update-order-number-settings', ...base, checkModuleAssigned('ORDERS'), checkPermission(MODULE, 'edit'), validate(orderNumberSettingsSchema, 'body'), companySettingsController.updateOrderNumberSettings);

// What Embroidery / Makkhi records are called (e.g. on an order). Only the
// names of modules the vendor has fully on are listed / accepted.
router.get('/get-module-display-names', ...base, checkPermission(MODULE, 'view'), companySettingsController.getModuleDisplayNames);
router.put('/update-module-display-names', ...base, checkPermission(MODULE, 'edit'), validate(moduleDisplayNamesSchema, 'body'), companySettingsController.updateModuleDisplayNames);

// The fabric roll sizes (meters per roll) Fabric Master stock picks from.
// Read while FABRIC_MASTER is assigned and on platform-wide; changed only
// while it is fully on for the vendor (the service checks both).
router.get('/get-fabric-roll-sizes', ...base, checkPermission(MODULE, 'view'), companySettingsController.getFabricRollSizes);
router.put('/update-fabric-roll-sizes', ...base, checkPermission(MODULE, 'edit'), validate(fabricRollSizesSchema, 'body'), companySettingsController.updateFabricRollSizes);

export default router;
