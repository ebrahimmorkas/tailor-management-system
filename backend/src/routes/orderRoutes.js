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
    updateOrderSchema,
    orderFabricIdParamSchema,
    orderIdParamSchema,
    orderEditFabricRollsParamSchema,
    listOrdersQuerySchema,
    deleteOrderQuerySchema
} from '../middlewares/validations/orderValidations.js';
import { customerIdParamSchema, prefetchQuerySchema } from '../middlewares/validations/customerMeasurementValidations.js';

// Every route: logged-in owner or staff + ORDERS module assigned.
//   read  (list, view)      - Orders on in WebsiteMaster + 'view'
//   write (create, edit, status, delete) - Orders on in WebsiteMaster AND
//         CompanyMaster + that permission (the owner has every permission)
//
// The customer picker works from ORDERS 'create' or 'edit' alone - a staff
// user does not need any Customers permission to pick or add the order's
// customer. The Customers module itself must still be usable by the vendor:
//   search          - CUSTOMERS assigned + its WebsiteMaster flag
//   create-customer - CUSTOMERS assigned + its flag in both masters
// The rest of the screen (cloth types, sub types, measurements) is read from
// whichever of those modules the vendor can read; the service leaves out the
// ones it cannot.
const MODULE = 'ORDERS';
const base = [authenticate, authorize('owner', 'staff'), checkModuleAssigned(MODULE)];
const read = [...base, checkFeatureAccess(FEATURE_FLAG, 'read'), checkPermission(MODULE, 'view')];
const write = (permission) => [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission(MODULE, permission)];
const createOrder = write('create');
const orderScreen = [...base, checkFeatureAccess(FEATURE_FLAG, 'write'), checkPermission.any(MODULE, ['create', 'edit'])];
const customersModule = checkModuleAssigned('CUSTOMERS');
const fabricModule = checkModuleAssigned('FABRIC_MASTER');
const idParam = validate(orderIdParamSchema, 'params');

const router = Router();

// --- Taking an order -------------------------------------------------------
router.get('/get-order-form-data', ...createOrder, orderController.getOrderFormData);

// The rolls of a fabric to cut an order's pieces from - with ORDERS
// 'create' alone (no Fabric Stock permission needed). The service checks
// that stock is kept for the vendor.
router.get(
    '/get-fabric-rolls/:id',
    ...createOrder,
    fabricModule,
    validate(orderFabricIdParamSchema, 'params'),
    orderController.getFabricRolls
);

router.post('/create-order', ...createOrder, validate(createOrderSchema, 'body'), orderController.createOrder);

// --- Customer picker (new order and edit) -----------------------------------
router.get(
    '/search-customers',
    ...orderScreen,
    customersModule,
    checkFeatureAccess(CUSTOMERS_FLAG, 'read'),
    validate(searchOrderCustomersQuerySchema, 'query'),
    orderController.searchCustomers
);
router.post(
    '/create-customer',
    ...orderScreen,
    customersModule,
    checkFeatureAccess(CUSTOMERS_FLAG, 'write'),
    validate(createOrderCustomerSchema, 'body'),
    orderController.createCustomer
);

// What a new order can be filled from once its customer is picked: their
// saved measurements (when Customer Measurements is readable - the service
// checks) and their newest order. ORDERS create / edit alone is enough.
router.get(
    '/get-customer-prefetch/:customerId',
    ...orderScreen,
    customersModule,
    checkFeatureAccess(CUSTOMERS_FLAG, 'read'),
    validate(customerIdParamSchema, 'params'),
    validate(prefetchQuerySchema, 'query'),
    orderController.getCustomerPrefetch
);

// --- Orders list / view -----------------------------------------------------
router.get('/get-orders', ...read, validate(listOrdersQuerySchema, 'query'), orderController.getOrders);
router.get('/get-order-usage', ...read, orderController.getOrderUsage);
router.get('/get-order/:id', ...read, idParam, orderController.getOrderById);

// --- Editing ----------------------------------------------------------------
router.get('/get-order-for-edit/:id', ...write('edit'), idParam, orderController.getOrderForEdit);
// The rolls free for THIS order (what it already cuts comes back if it takes less).
router.get(
    '/get-order-fabric-rolls/:id/:fabricId',
    ...write('edit'),
    fabricModule,
    validate(orderEditFabricRollsParamSchema, 'params'),
    orderController.getOrderFabricRolls
);
router.put('/update-order/:id', ...write('edit'), idParam, validate(updateOrderSchema, 'body'), orderController.updateOrder);

// --- Status / delete --------------------------------------------------------
router.patch('/activate-order/:id', ...write('changeStatus'), idParam, orderController.activateOrder);
router.patch('/deactivate-order/:id', ...write('changeStatus'), idParam, orderController.deactivateOrder);
router.delete(
    '/delete-order/:id',
    ...write('delete'),
    idParam,
    validate(deleteOrderQuerySchema, 'query'),
    orderController.deleteOrder
);

export default router;
