import { Router } from 'express';
import fabricStockController from '../controllers/fabricStockController.js';
import { FEATURE_FLAG } from '../controllers/fabricMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';
import checkModuleAssigned from '../middlewares/checkModuleAssigned.js';
import checkFeatureAccess from '../middlewares/checkFeatureAccess.js';
import checkPermission from '../middlewares/checkPermission.js';
import validate from '../middlewares/validate.js';
import {
    fabricIdParamSchema,
    listStockQuerySchema,
    rollsQuerySchema,
    increaseStockSchema,
    decreaseStockSchema,
    adjustStockSchema,
    stockHistoryQuerySchema
} from '../middlewares/validations/fabricStockValidations.js';

// Every route - reads too: logged-in owner or staff + FABRIC_MASTER AND
// FABRIC_STOCK assigned + Fabric Master's flag on in WebsiteMaster AND
// CompanyMaster ('write' level). With the vendor's flag off, stock is not
// tracked at all (shown as unlimited in Fabric Master), so this module is
// hidden and refused entirely - unlike other modules, which stay readable.
// Then the user's permission in FABRIC_STOCK.
const MODULE = 'FABRIC_STOCK';
const base = [
    authenticate,
    authorize('owner', 'staff'),
    checkModuleAssigned('FABRIC_MASTER'),
    checkModuleAssigned(MODULE),
    checkFeatureAccess(FEATURE_FLAG, 'write')
];
const can = (permission) => [...base, checkPermission(MODULE, permission)];
const idParam = validate(fabricIdParamSchema, 'params');

const router = Router();

router.get('/get-stock', ...can('view'), validate(listStockQuerySchema, 'query'), fabricStockController.getStock);
router.get('/get-rolls/:id', ...can('view'), idParam, validate(rollsQuerySchema, 'query'), fabricStockController.getRolls);
router.get('/get-stock-history', ...can('view'), validate(stockHistoryQuerySchema, 'query'), fabricStockController.getStockHistory);
router.get('/get-stock-history-users', ...can('view'), fabricStockController.getStockHistoryUsers);

router.post('/increase-stock/:id', ...can('increaseStock'), idParam, validate(increaseStockSchema, 'body'), fabricStockController.increaseStock);
router.post('/decrease-stock/:id', ...can('decreaseStock'), idParam, validate(decreaseStockSchema, 'body'), fabricStockController.decreaseStock);
router.post('/adjust-stock/:id', ...can('adjustStock'), idParam, validate(adjustStockSchema, 'body'), fabricStockController.adjustStock);

export default router;
