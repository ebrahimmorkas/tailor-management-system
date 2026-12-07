import { Router } from 'express';
import orderController, { FEATURE_FLAG, CUSTOMERS_FLAG } from '../controllers/orderController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import {
    searchOrderCustomersQuerySchema,
    createOrderCustomerSchema,
    createOrderSchema,
    orderFabricIdParamSchema
} from '../middlewares/validations/orderValidations.js';

// Every route here belongs to the Create Order screen: logged-in owner or
// staff + ORDERS module assigned + Orders switched on in WebsiteMaster AND
// CompanyMaster (taking an order is a write) + the user's ORDERS 'create'
// permission (the owner has every permission).
//
// The customer picker works from ORDERS 'create' alone - a staff user does
// not need any Customers permission to pick or add the order's customer.
// The Customers module itself must still be usable by the vendor:
//   search          - CUSTOMERS assigned + its WebsiteMaster flag
//   create-customer - CUSTOMERS assigned + its flag in both masters
// The rest of the screen (cloth types, sub types, measurements) is read from
// whichever of those modules the vendor can read; the service leaves out the
// ones it cannot.
const MODULE = 'ORDERS';
const createOrder = [
    authenticate,
    authorize('owner', 'staff'),
    checkModuleAssigned(MODULE),
    checkFeatureAccess(FEATURE_FLAG, 'write'),
    checkPermission(MODULE, 'create')
];
const customersModule = checkModuleAssigned('CUSTOMERS');

const router = Router();

router.get('/get-order-form-data', ...createOrder, orderController.getOrderFormData);

// The rolls of a fabric to cut an order's pieces from - with ORDERS
// 'create' alone (no Fabric Stock permission needed). The service checks
// that stock is kept for the vendor.
router.get(
    '/get-fabric-rolls/:id',
    ...createOrder,
    checkModuleAssigned('FABRIC_MASTER'),
    validate(orderFabricIdParamSchema, 'params'),
    orderController.getFabricRolls
);

router.post('/create-order', ...createOrder, validate(createOrderSchema, 'body'), orderController.createOrder);

router.get(
    '/search-customers',
    ...createOrder,
    customersModule,
    checkFeatureAccess(CUSTOMERS_FLAG, 'read'),
    validate(searchOrderCustomersQuerySchema, 'query'),
    orderController.searchCustomers
);
router.post(
    '/create-customer',
    ...createOrder,
    customersModule,
    checkFeatureAccess(CUSTOMERS_FLAG, 'write'),
    validate(createOrderCustomerSchema, 'body'),
    orderController.createCustomer
);

export default router;
