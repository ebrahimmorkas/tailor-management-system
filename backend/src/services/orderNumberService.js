import OrderNumberCounter from '../models/OrderNumberCounter.js';
import Order from '../models/Order.js';
import { DEFAULT_ORDER_NUMBER_SETTINGS } from '../models/CompanySettings.js';
import sequenceNumberService from './common/sequenceNumberService.js';
import common from '../utils/common.js';

// Orders' numbers - see services/common/sequenceNumberService.js.
const KIND = Object.freeze({
    label: 'Order number',
    settingsName: 'Order Number',
    recordsNoun: 'orders',
    CounterModel: OrderNumberCounter,
    RecordModel: Order,
    field: 'orderNumber'
});

const MESSAGES = Object.freeze({
    deleted: (orderNumber) => `Order number "${orderNumber}" belonged to a deleted order and cannot be reused.`,
    taken: (orderNumber) => `Order number "${orderNumber}" is already used by another order.`
});

// This vendor's order number settings (defaults for anything not saved).
const resolveOrderNumberSettings = (companySettingsData) => {
    try {
        return sequenceNumberService.resolveSettings(companySettingsData?.orderNumberSettings, DEFAULT_ORDER_NUMBER_SETTINGS);
    } catch (err) {
        throw err;
    }
};

const getOrderNumberError = (orderNumber, settings) => {
    try {
        return sequenceNumberService.getNumberError(orderNumber, settings, KIND.label);
    } catch (err) {
        throw err;
    }
};

const buildOrderNumber = (sequence, settings) => {
    try {
        return sequenceNumberService.buildNumber(sequence, settings);
    } catch (err) {
        throw err;
    }
};

// @returns returnResult - meta.orderNumber
const generateOrderNumber = async (vendorId, settings) => {
    try {
        const result = await sequenceNumberService.generateNumber(KIND, vendorId, settings);
        if (!result.isSuccess) return result;
        return common.returnResult(true, 200, 'Order number generated', { orderNumber: result.meta.number });
    } catch (err) {
        throw err;
    }
};

const checkOrderNumberAvailable = async (vendorId, orderNumber) => {
    try {
        return await sequenceNumberService.checkNumberAvailable(KIND, vendorId, orderNumber, MESSAGES);
    } catch (err) {
        throw err;
    }
};

export default {
    MESSAGES,
    resolveOrderNumberSettings,
    getOrderNumberError,
    buildOrderNumber,
    generateOrderNumber,
    checkOrderNumberAvailable
};
