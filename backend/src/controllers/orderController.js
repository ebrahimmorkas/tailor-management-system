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

// A fabric for the order's fabric picker. totalMeters only means something
// while stock is tracked (features.fabricStock).
const formatFabric = (fabric) => {
    try {
        return {
            _id: common.encodeId(fabric._id),
            name: fabric.name,
            code: fabric.code,
            pricePerMeter: fabric.pricePerMeter ?? null,
            totalMeters: fabric.totalMeters ?? 0,
            totalRolls: fabric.totalRolls ?? 0,
            image: recordImagesService.formatImages(fabric.images)[0] || null
        };
    } catch (err) {
        throw err;
    }
};

const formatRoll = (roll) => {
    try {
        return {
            _id: common.encodeId(roll._id),
            rollNumber: roll.rollNumber,
            rollSize: roll.rollSize,
            remainingMeters: roll.remainingMeters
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
        const { clothTypes, measurements, embroideries, makkhis, fabrics, features, customerConfig, orderNumber } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            clothTypes: clothTypes.map(formatClothType),
            measurements: measurements.map(formatMeasurement),
            embroideries: embroideries.map(formatDesign),
            makkhis: makkhis.map(formatDesign),
            fabrics: fabrics.map(formatFabric),
            features,
            customerConfig,
            // The order number settings: manual = typed on the screen.
            orderNumber,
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

const getFabricRolls = async (req, res) => {
    try {
        const fabricId = common.tryDecodeId(req.params.id);
        if (!fabricId) {
            return common.sendError(res, 400, 'Invalid fabric id.');
        }
        const result = await orderService.fetchFabricRolls(req.vendorId, fabricId, req.websiteMasterData, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            fabricId: common.encodeId(result.meta.fabric._id),
            rolls: result.meta.rolls.map(formatRoll)
        });
    } catch (error) {
        logger.logException('orderController: getFabricRolls - Exception while fetching fabric rolls', { error });
    }
};

// Decodes one id; `bad` collects the failure.
const decodeInto = (value, bad) => {
    try {
        if (value === null || value === undefined) return null;
        const decoded = common.tryDecodeId(value);
        if (!decoded) bad.found = true;
        return decoded;
    } catch (err) {
        throw err;
    }
};

// Every id in a validated create-order body, decoded; null when any is invalid.
const decodeOrderBody = (body) => {
    try {
        const bad = { found: false };
        const id = (value) => decodeInto(value, bad);
        const decoded = {
            ...body,
            customerId: id(body.customerId),
            items: body.items.map((item) => ({
                ...item,
                clothTypeId: id(item.clothTypeId),
                blocks: item.blocks.map((block) => ({
                    ...block,
                    subTypeId: id(block.subTypeId),
                    sets: block.sets.map((set) => ({
                        ...set,
                        measurements: set.measurements.map((m) => ({ ...m, measurementId: id(m.measurementId) })),
                        embroideries: set.embroideries.map((tag) => ({ ...tag, designId: id(tag.designId) })),
                        makkhis: set.makkhis.map((tag) => ({ ...tag, designId: id(tag.designId) })),
                        fabrics: set.fabrics.map((line) => ({
                            ...line,
                            fabricId: id(line.fabricId),
                            rolls: line.rolls.map((roll) => ({ ...roll, rollId: id(roll.rollId) }))
                        }))
                    }))
                }))
            }))
        };
        return bad.found ? null : decoded;
    } catch (err) {
        throw err;
    }
};

const createOrder = async (req, res) => {
    try {
        const data = decodeOrderBody(req.body);
        if (!data) {
            return common.sendError(res, 400, 'Something on this order is invalid. Please reload the page and try again.');
        }
        const result = await orderService.createOrder(req.vendorId, data, req.user._id, {
            websiteMasterData: req.websiteMasterData,
            companyMasterData: req.companyMasterData,
            companySettingsData: req.companySettingsData
        });
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { order } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            _id: common.encodeId(order._id),
            orderNumber: order.orderNumber,
            orderDate: order.orderDate,
            totalQuantity: order.totalQuantity,
            totalAmount: order.totalAmount
        });
    } catch (error) {
        logger.logException('orderController: createOrder - Exception while creating order', { error });
    }
};

export default {
    getOrderFormData,
    getFabricRolls,
    createOrder,
    searchCustomers,
    createCustomer
};
