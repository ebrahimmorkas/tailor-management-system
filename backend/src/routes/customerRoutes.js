import { Router } from 'express';
import customerController from '../controllers/customerController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import {
    createCustomerSchema,
    updateCustomerSchema,
    customerIdParamSchema,
    listCustomersQuerySchema
} from '../middlewares/validations/customerValidations.js';

const FEATURE_FLAG = 'isCustomersModuleFeatureOn';

// Every route: logged-in owner or staff + CUSTOMERS module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only
//           vendor) + the user's 'view' permission
//   write - WebsiteMaster AND CompanyMaster flag on + the user's permission
//           for that operation (the owner has every permission)
const MODULE = 'CUSTOMERS';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const idParam = validate(customerIdParamSchema, 'params');

const router = Router();

router.get('/get-customers', ...read, validate(listCustomersQuerySchema, 'query'), customerController.getCustomers);
router.get('/get-customer-usage', ...read, customerController.getCustomerUsage);
router.get('/get-customer/:id', ...read, idParam, customerController.getCustomerById);

router.post('/create-customer', ...write('create'), validate(createCustomerSchema, 'body'), customerController.createCustomer);
router.put('/update-customer/:id', ...write('edit'), idParam, validate(updateCustomerSchema, 'body'), customerController.updateCustomer);
router.patch('/activate-customer/:id', ...write('changeStatus'), idParam, customerController.activateCustomer);
router.patch('/deactivate-customer/:id', ...write('changeStatus'), idParam, customerController.deactivateCustomer);
router.delete('/delete-customer/:id', ...write('delete'), idParam, customerController.deleteCustomer);

export default router;
