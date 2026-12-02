import { Router } from 'express';
import customerController from '../controllers/customerController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import validate from '../middlewares/validate.js';
import {
    createCustomerSchema,
    updateCustomerSchema,
    customerIdParamSchema,
    listCustomersQuerySchema
} from '../middlewares/validations/customerValidations.js';

const FEATURE_FLAG = 'isCustomersModuleFeatureOn';

// Every route: logged-in owner + CUSTOMERS module assigned.
//   read  - WebsiteMaster flag on (CompanyMaster flag may be off: read-only vendor)
//   write - WebsiteMaster AND CompanyMaster flag on
const base = [authenticate, authorize('owner'), checkModuleAssigned('CUSTOMERS')];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read')];
const write = [...base, checkFeatureAccess(FEATURE_FLAG, 'write')];
const idParam = validate(customerIdParamSchema, 'params');

const router = Router();

router.get('/get-customers', ...read, validate(listCustomersQuerySchema, 'query'), customerController.getCustomers);
router.get('/get-customer-usage', ...read, customerController.getCustomerUsage);
router.get('/get-customer/:id', ...read, idParam, customerController.getCustomerById);

router.post('/create-customer', ...write, validate(createCustomerSchema, 'body'), customerController.createCustomer);
router.put('/update-customer/:id', ...write, idParam, validate(updateCustomerSchema, 'body'), customerController.updateCustomer);
router.patch('/activate-customer/:id', ...write, idParam, customerController.activateCustomer);
router.patch('/deactivate-customer/:id', ...write, idParam, customerController.deactivateCustomer);
router.delete('/delete-customer/:id', ...write, idParam, customerController.deleteCustomer);

export default router;
