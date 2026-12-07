import BillNumberCounter from '../models/BillNumberCounter.js';
import Customer from '../models/Customer.js';
import { DEFAULT_BILL_NUMBER_SETTINGS } from '../models/CompanySettings.js';
import sequenceNumberService from './common/sequenceNumberService.js';
import common from '../utils/common.js';

// Customers' bill numbers - see services/common/sequenceNumberService.js.
const KIND = Object.freeze({
    label: 'Bill number',
    settingsName: 'Bill Number',
    recordsNoun: 'customers',
    CounterModel: BillNumberCounter,
    RecordModel: Customer,
    field: 'billNumber'
});

const MESSAGES = Object.freeze({
    deleted: (billNumber) => `Bill number "${billNumber}" belonged to a deleted customer and cannot be reused.`,
    taken: (billNumber) => `Bill number "${billNumber}" is already assigned to another customer.`
});

// This vendor's bill number settings (defaults for anything not saved).
const resolveBillNumberSettings = (companySettingsData) => {
    try {
        return sequenceNumberService.resolveSettings(companySettingsData?.billNumberSettings, DEFAULT_BILL_NUMBER_SETTINGS);
    } catch (err) {
        throw err;
    }
};

const getBillNumberError = (billNumber, settings) => {
    try {
        return sequenceNumberService.getNumberError(billNumber, settings, KIND.label);
    } catch (err) {
        throw err;
    }
};

const buildBillNumber = (sequence, settings) => {
    try {
        return sequenceNumberService.buildNumber(sequence, settings);
    } catch (err) {
        throw err;
    }
};

// @returns returnResult - meta.billNumber
const generateBillNumber = async (vendorId, settings) => {
    try {
        const result = await sequenceNumberService.generateNumber(KIND, vendorId, settings);
        if (!result.isSuccess) return result;
        return common.returnResult(true, 200, 'Bill number generated', { billNumber: result.meta.number });
    } catch (err) {
        throw err;
    }
};

const checkBillNumberAvailable = async (vendorId, billNumber, excludeCustomerId = null) => {
    try {
        return await sequenceNumberService.checkNumberAvailable(KIND, vendorId, billNumber, MESSAGES, excludeCustomerId);
    } catch (err) {
        throw err;
    }
};

export default {
    resolveBillNumberSettings,
    getBillNumberError,
    buildBillNumber,
    generateBillNumber,
    checkBillNumberAvailable
};
