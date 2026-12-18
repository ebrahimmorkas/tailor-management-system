import customerMeasurementService from '../services/customerMeasurementService.js';
import { formatProfile, formatLastOrder } from './customerMeasurementController.js';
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
            // Embroidery only: 'HAND' | 'MACHINE' (null = not set).
            embroideryType: design.embroideryType ?? null,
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

// The order screen's data (new order and edit alike).
const formatFormData = ({ clothTypes, measurements, embroideries, makkhis, fabrics, features, customerConfig, orderNumber }) => {
    try {
        return {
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
        };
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
        return common.sendSuccess(res, result.statusCode, result.message, formatFormData(result.meta));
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

const getCustomerPrefetch = async (req, res) => {
    try {
        const customerId = common.tryDecodeId(req.params.customerId);
        const excludeOrderId = req.query.excludeOrderId ? common.tryDecodeId(req.query.excludeOrderId) : null;
        if (!customerId || (req.query.excludeOrderId && !excludeOrderId)) {
            return common.sendError(res, 400, 'Invalid customer.');
        }
        const result = await customerMeasurementService.fetchPrefetch(
            req.vendorId, customerId, req.websiteMasterData, req.companyMasterData, { excludeOrderId }
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { access, profiles, lastOrder } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            access,
            profiles: profiles.map(formatProfile),
            lastOrder: formatLastOrder(lastOrder)
        });
    } catch (error) {
        logger.logException('orderController: getCustomerPrefetch - Exception while fetching customer data', { error });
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
                        profile: set.profile ? { ...set.profile, profileId: id(set.profile.profileId) } : null,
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
        const result = await orderService.createOrder(req.vendorId, data, req.user._id, masterData(req));
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { order } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            _id: common.encodeId(order._id),
            orderNumber: order.orderNumber,
            orderDate: order.orderDate,
            totalQuantity: order.totalQuantity,
            totalAmount: order.totalAmount,
            measurementsNote: result.meta.measurementsNote || null
        });
    } catch (error) {
        logger.logException('orderController: createOrder - Exception while creating order', { error });
    }
};

// ---------------------------------------------------------------------------
// Orders list, view, edit, status, delete
// ---------------------------------------------------------------------------

const INVALID_ORDER_ID_MESSAGE = 'Invalid order id.';

// Whether this vendor may change orders (the routes enforce it; this only
// lets the UI hide those actions). Reading is already allowed here.
const canWrite = (req) => !!(req.websiteMasterData?.[FEATURE_FLAG] && req.companyMasterData?.[FEATURE_FLAG]);

const formatCustomerSnapshot = (customer) => {
    try {
        return {
            name: customer?.name ?? null,
            billNumber: customer?.billNumber ?? null,
            phoneNumber: customer?.phoneNumber ?? null
        };
    } catch (err) {
        throw err;
    }
};

// One row of the orders list.
const formatOrderRow = (order) => {
    try {
        return {
            _id: common.encodeId(order._id),
            orderNumber: order.orderNumber,
            orderDate: order.orderDate,
            deliveryDate: order.deliveryDate ?? null,
            customer: formatCustomerSnapshot(order.customer),
            totalQuantity: order.totalQuantity,
            totalAmount: order.totalAmount,
            status: order.status,
            workStage: order.workStage || 'PENDING',
            deliveredQuantity: order.deliveredQuantity || 0,
            hasStockCuts: !!order.hasStockCuts,
            createdAt: order.createdAt,
            updatedAt: order.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

// balance = what is left to pay (worked out in cents, so it never drifts).
const formatPayment = (order) => {
    try {
        const advance = order.payment?.advance ?? null;
        return {
            advance,
            advanceMethod: order.payment?.advanceMethod ?? null,
            balance: (Math.round(order.totalAmount * 100) - Math.round((advance ?? 0) * 100)) / 100,
            balanceMethod: order.payment?.balanceMethod ?? null
        };
    } catch (err) {
        throw err;
    }
};

const formatTagForView = (tag) => {
    try {
        return { name: tag.name, code: tag.code, embroideryType: tag.embroideryType ?? null, price: tag.price ?? null, pieces: tag.pieces, amount: tag.amount };
    } catch (err) {
        throw err;
    }
};

// The whole order as saved, for the read-only view - names and prices of
// the time, no ids.
const formatOrderForView = (order) => {
    try {
        return {
            ...formatOrderRow(order),
            payment: formatPayment(order),
            items: order.items.map((item) => ({
                clothTypeName: item.clothTypeName,
                includeEmbroidery: item.includeEmbroidery,
                includeMakkhi: item.includeMakkhi,
                quantity: item.quantity,
                subtotal: item.subtotal,
                blocks: item.blocks.map((block) => ({
                    subTypeName: block.subTypeName,
                    unitPrice: block.unitPrice ?? null,
                    quantity: block.quantity,
                    stitchingAmount: block.stitchingAmount,
                    designsAmount: block.designsAmount,
                    fabricAmount: block.fabricAmount,
                    calculatedAmount: block.calculatedAmount,
                    amount: block.amount,
                    amountOverridden: block.amountOverridden,
                    sets: block.sets.map((set) => ({
                        quantity: set.quantity,
                        description: set.description,
                        measurements: set.measurements.map((m) => ({ name: m.name, code: m.code, value: m.value })),
                        embroideries: set.embroideries.map(formatTagForView),
                        makkhis: set.makkhis.map(formatTagForView),
                        fabrics: set.fabrics.map((line) => ({
                            source: line.source,
                            fabricName: line.fabricName,
                            fabricCode: line.fabricCode,
                            pricePerMeter: line.pricePerMeter ?? null,
                            pieces: line.pieces,
                            metersPerPiece: line.metersPerPiece ?? null,
                            totalMeters: line.totalMeters ?? null,
                            metersBrought: line.metersBrought ?? null,
                            amount: line.amount,
                            rolls: line.rolls.map((cut) => ({ rollNumber: cut.rollNumber, rollSize: cut.rollSize, meters: cut.meters }))
                        }))
                    }))
                }))
            }))
        };
    } catch (err) {
        throw err;
    }
};

const formatTagForEdit = (tag) => {
    try {
        return { designId: common.encodeId(tag.designId), pieces: tag.pieces };
    } catch (err) {
        throw err;
    }
};

// The order in the shape the order screen fills its form from (encoded ids).
const formatOrderForEdit = (order) => {
    try {
        return {
            _id: common.encodeId(order._id),
            orderNumber: order.orderNumber,
            orderDate: order.orderDate,
            deliveryDate: order.deliveryDate ?? null,
            status: order.status,
            payment: formatPayment(order),
            customer: order.customerId ? { _id: common.encodeId(order.customerId), ...formatCustomerSnapshot(order.customer) } : null,
            items: order.items.map((item) => ({
                clothTypeId: common.encodeId(item.clothTypeId),
                includeEmbroidery: item.includeEmbroidery,
                includeMakkhi: item.includeMakkhi,
                blocks: item.blocks.map((block) => ({
                    subTypeId: block.subTypeId ? common.encodeId(block.subTypeId) : null,
                    // Typed over = kept as typed; else worked out again.
                    amount: block.amountOverridden ? block.amount : null,
                    sets: block.sets.map((set) => ({
                        key: set.key || null,
                        quantity: set.quantity,
                        description: set.description,
                        measurements: set.measurements.map((m) => ({ measurementId: common.encodeId(m.measurementId), value: m.value })),
                        embroideries: set.embroideries.map(formatTagForEdit),
                        makkhis: set.makkhis.map(formatTagForEdit),
                        fabrics: set.fabrics.map((line) => ({
                            source: line.source,
                            fabricId: line.fabricId ? common.encodeId(line.fabricId) : null,
                            pieces: line.pieces,
                            metersPerPiece: line.metersPerPiece ?? null,
                            metersBrought: line.metersBrought ?? null,
                            rolls: line.rolls.map((cut) => ({
                                rollId: common.encodeId(cut.rollId), rollNumber: cut.rollNumber, rollSize: cut.rollSize, meters: cut.meters
                            }))
                        }))
                    }))
                }))
            }))
        };
    } catch (err) {
        throw err;
    }
};

const masterData = (req) => ({
    websiteMasterData: req.websiteMasterData,
    companyMasterData: req.companyMasterData,
    companySettingsData: req.companySettingsData,
    // For the history of the customer's saved measurements.
    actorName: req.authUser?.name || null
});

const getOrders = async (req, res) => {
    try {
        const result = await orderService.fetchOrders(req.vendorId, req.websiteMasterData, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { orders, pagination, usage, stockTracked } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            orders: orders.map(formatOrderRow),
            pagination,
            usage,
            stockTracked,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('orderController: getOrders - Exception while fetching orders', { error });
    }
};

const getOrderUsage = async (req, res) => {
    try {
        const result = await orderService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('orderController: getOrderUsage - Exception while fetching order usage', { error });
    }
};

const getOrderById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ORDER_ID_MESSAGE);
        }
        const result = await orderService.fetchOrderById(req.vendorId, id, req.websiteMasterData, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { order, createdByName, updatedByName, hasStockCuts, stockTracked } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            ...formatOrderForView({ ...order, hasStockCuts }),
            createdByName,
            updatedByName,
            stockTracked,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('orderController: getOrderById - Exception while fetching order', { error });
    }
};

const getOrderForEdit = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ORDER_ID_MESSAGE);
        }
        const { websiteMasterData, companyMasterData, companySettingsData } = masterData(req);
        const result = await orderService.fetchOrderForEdit(req.vendorId, id, websiteMasterData, companyMasterData, companySettingsData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            ...formatFormData(result.meta),
            order: formatOrderForEdit(result.meta.order)
        });
    } catch (error) {
        logger.logException('orderController: getOrderForEdit - Exception while fetching order for editing', { error });
    }
};

const getOrderFabricRolls = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        const fabricId = common.tryDecodeId(req.params.fabricId);
        if (!id || !fabricId) {
            return common.sendError(res, 400, !id ? INVALID_ORDER_ID_MESSAGE : 'Invalid fabric id.');
        }
        const result = await orderService.fetchOrderFabricRolls(req.vendorId, id, fabricId, req.websiteMasterData, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            fabricId: common.encodeId(result.meta.fabric._id),
            rolls: result.meta.rolls.map(formatRoll)
        });
    } catch (error) {
        logger.logException('orderController: getOrderFabricRolls - Exception while fetching rolls for editing', { error });
    }
};

const updateOrder = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ORDER_ID_MESSAGE);
        }
        const data = decodeOrderBody(req.body);
        if (!data) {
            return common.sendError(res, 400, 'Something on this order is invalid. Please reload the page and try again.');
        }
        const result = await orderService.updateOrder(req.vendorId, id, data, req.user._id, masterData(req));
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { order } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            _id: common.encodeId(order._id),
            orderNumber: order.orderNumber,
            totalQuantity: order.totalQuantity,
            totalAmount: order.totalAmount,
            // Notes fabric that could not go back to stock, if any.
            message: result.message,
            measurementsNote: result.meta.measurementsNote || null
        });
    } catch (error) {
        logger.logException('orderController: updateOrder - Exception while updating order', { error });
    }
};

const changeStatus = async (req, res, nextStatus) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ORDER_ID_MESSAGE);
        }
        const result = await orderService.changeOrderStatus(req.vendorId, id, nextStatus, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('orderController: changeStatus - Exception while changing order status', { nextStatus, error });
    }
};

const activateOrder = async (req, res) => {
    try {
        return await changeStatus(req, res, 'A');
    } catch (error) {
        logger.logException('orderController: activateOrder - Exception while activating order', { error });
    }
};

const deactivateOrder = async (req, res) => {
    try {
        return await changeStatus(req, res, 'I');
    } catch (error) {
        logger.logException('orderController: deactivateOrder - Exception while deactivating order', { error });
    }
};

const deleteOrder = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ORDER_ID_MESSAGE);
        }
        const result = await orderService.deleteOrder(
            req.vendorId, id, req.user._id, { ...req.query, actorName: req.authUser?.name || null }, masterData(req)
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        // The message says how much fabric went back to stock - the screen shows it.
        return common.sendSuccess(res, result.statusCode, result.message, { message: result.message });
    } catch (error) {
        logger.logException('orderController: deleteOrder - Exception while deleting order', { error });
    }
};

export default {
    getCustomerPrefetch,
    getOrderFormData,
    getFabricRolls,
    createOrder,
    searchCustomers,
    createCustomer,
    getOrders,
    getOrderUsage,
    getOrderById,
    getOrderForEdit,
    getOrderFabricRolls,
    updateOrder,
    activateOrder,
    deactivateOrder,
    deleteOrder
};
