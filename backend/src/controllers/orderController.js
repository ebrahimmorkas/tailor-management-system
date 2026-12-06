import orderService from '../services/orderService.js';
import recordImagesService from '../services/common/recordImagesService.js';
import { ORDER_LIMITS } from '../middlewares/validations/orderValidations.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isOrderFeatureOn';
export const CUSTOMERS_FLAG = 'isCustomersModuleFeatureOn';

// Raw ids never leave the server.
const formatClothType = (type) => {
    try {
        return {
            _id: common.encodeId(type._id),
            name: type.name,
            // null = no price set; the order screen then starts the amount at 0.
            price: type.price ?? null,
            subTypes: type.subTypes.map((subType) => ({
                _id: common.encodeId(subType._id),
                name: subType.name,
                price: subType.price ?? null
            }))
        };
    } catch (err) {
        throw err;
    }
};

const formatMeasurement = (measurement) => {
    try {
        return { _id: common.encodeId(measurement._id), name: measurement.name, code: measurement.code };
    } catch (err) {
        throw err;
    }
};

const formatDesign = (design) => {
    try {
        return {
            _id: common.encodeId(design._id),
            name: design.name,
            code: design.code,
            description: design.description || '',
            price: design.price ?? null,
            // In the vendor's order - the first is the main image.
            images: recordImagesService.formatImages(design.images)
        };
    } catch (err) {
        throw err;
    }
};

const formatCustomer = (customer) => {
    try {
        return { ...customer, _id: common.encodeId(customer._id) };
    } catch (err) {
        throw err;
    }
};

const getOrderFormData = async (req, res) => {
    try {
        const result = await orderService.fetchOrderFormData(
            req.vendorId, req.websiteMasterData, req.companyMasterData, req.companySettingsData
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { clothTypes, measurements, embroideries, makkhis, features, customerConfig } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            clothTypes: clothTypes.map(formatClothType),
            measurements: measurements.map(formatMeasurement),
            embroideries: embroideries.map(formatDesign),
            makkhis: makkhis.map(formatDesign),
            features,
            customerConfig,
            limits: ORDER_LIMITS
        });
    } catch (error) {
        logger.logException('orderController: getOrderFormData - Exception while fetching order form data', { error });
    }
};

const searchCustomers = async (req, res) => {
    try {
        const result = await orderService.searchCustomers(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            customers: result.meta.customers.map(formatCustomer)
        });
    } catch (error) {
        logger.logException('orderController: searchCustomers - Exception while searching customers', { error });
    }
};

const createCustomer = async (req, res) => {
    try {
        const result = await orderService.createCustomer(
            req.vendorId, req.companyMasterData, req.companySettingsData, req.body, req.user._id
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatCustomer(result.meta.customer));
    } catch (error) {
        logger.logException('orderController: createCustomer - Exception while creating customer', { error });
    }
};

export default {
    getOrderFormData,
    searchCustomers,
    createCustomer
};
