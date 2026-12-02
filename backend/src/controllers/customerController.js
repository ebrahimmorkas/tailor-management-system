import customerService from '../services/customerService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

const FEATURE_FLAG = 'isCustomersModuleFeatureOn';
const INVALID_ID_MESSAGE = 'Invalid customer id.';

// Raw ids never leave the server - only the encoded _id and plain fields.
// The service already left itsNumber out when the vendor does not use it.
const formatCustomer = (customer) => ({ ...customer, _id: common.encodeId(customer._id) });

// Whether this vendor may create/update/delete (the routes enforce it; this
// only lets the UI hide those actions). Read access is already granted here.
const canWrite = (req) => !!(req.websiteMasterData?.[FEATURE_FLAG] && req.companyMasterData?.[FEATURE_FLAG]);

const getCustomers = async (req, res) => {
    try {
        const result = await customerService.fetchCustomers(req.vendorId, req.companyMasterData, req.companySettingsData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { customers, pagination, usage, config } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            customers: customers.map(formatCustomer),
            pagination,
            usage,
            config,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('customerController: getCustomers - Exception while fetching customers', { error });
    }
};

const getCustomerUsage = async (req, res) => {
    try {
        const result = await customerService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('customerController: getCustomerUsage - Exception while fetching usage', { error });
    }
};

const getCustomerById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ID_MESSAGE);
        }
        const result = await customerService.fetchCustomerById(req.vendorId, req.companyMasterData, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatCustomer(result.meta.customer));
    } catch (error) {
        logger.logException('customerController: getCustomerById - Exception while fetching customer', { error });
    }
};

const createCustomer = async (req, res) => {
    try {
        const result = await customerService.createCustomer(
            req.vendorId, req.companyMasterData, req.companySettingsData, req.body, req.user._id
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatCustomer(result.meta.customer));
    } catch (error) {
        logger.logException('customerController: createCustomer - Exception while creating customer', { error });
    }
};

const updateCustomer = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ID_MESSAGE);
        }
        const result = await customerService.updateCustomer(
            req.vendorId, req.companyMasterData, req.companySettingsData, id, req.body, req.user._id
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatCustomer(result.meta.customer));
    } catch (error) {
        logger.logException('customerController: updateCustomer - Exception while updating customer', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ID_MESSAGE);
        }
        const result = await customerService.changeCustomerStatus(req.vendorId, id, status, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`customerController: changeStatus(${status}) - Exception while changing customer status`, { error });
    }
};

const deleteCustomer = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, INVALID_ID_MESSAGE);
        }
        const result = await customerService.deleteCustomer(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('customerController: deleteCustomer - Exception while deleting customer', { error });
    }
};

export default {
    getCustomers,
    getCustomerUsage,
    getCustomerById,
    createCustomer,
    updateCustomer,
    activateCustomer: changeStatus('A'),
    deactivateCustomer: changeStatus('I'),
    deleteCustomer
};
