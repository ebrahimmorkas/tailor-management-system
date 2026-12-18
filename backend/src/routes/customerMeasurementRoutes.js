import { Router } from 'express';
import customerMeasurementController from '../controllers/customerMeasurementController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import {
    createProfileSchema,
    updateProfileSchema,
    profileIdParamSchema,
    customerIdParamSchema,
    searchProfileCustomersQuerySchema,
    createProfileCustomerSchema
} from '../middlewares/validations/customerMeasurementValidations.js';

const FEATURE_FLAG = 'isCustomerMeasurementsFeatureOn';
const CUSTOMERS_FLAG = 'isCustomersModuleFeatureOn';

// Every route: logged-in owner or staff + CUSTOMER_MEASUREMENTS assigned.
//   read  - WebsiteMaster flag on + 'view'
//   write - WebsiteMaster AND CompanyMaster flag on + that permission
// Picking / adding the customer works from this module's permissions alone
// (no Customers permission needed), but the Customers module must be usable
// by the vendor: search = assigned + its WebsiteMaster flag; add = its flag
// in both masters.
const MODULE = 'CUSTOMER_MEASUREMENTS';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const customersModule = checkModuleAssigned('CUSTOMERS');
const idParam = validate(profileIdParamSchema, 'params');

const router = Router();

router.get('/get-form-data', ...read, customerMeasurementController.getFormData);
router.get('/get-customer-profiles/:customerId', ...read, validate(customerIdParamSchema, 'params'), customerMeasurementController.getCustomerProfiles);
router.get('/get-profile-history/:id', ...read, idParam, customerMeasurementController.getProfileHistory);
router.get(
    '/search-customers',
    ...read,
    customersModule,
    checkFeatureAccess(CUSTOMERS_FLAG, 'read'),
    validate(searchProfileCustomersQuerySchema, 'query'),
    customerMeasurementController.searchCustomers
);

router.post(
    '/create-customer',
    ...write('create'),
    customersModule,
    checkFeatureAccess(CUSTOMERS_FLAG, 'write'),
    validate(createProfileCustomerSchema, 'body'),
    customerMeasurementController.createCustomer
);
router.post('/create-profile', ...write('create'), validate(createProfileSchema, 'body'), customerMeasurementController.createProfile);
router.put('/update-profile/:id', ...write('edit'), idParam, validate(updateProfileSchema, 'body'), customerMeasurementController.updateProfile);
router.delete('/delete-profile/:id', ...write('delete'), idParam, customerMeasurementController.deleteProfile);

export default router;
