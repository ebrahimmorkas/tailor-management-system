import companySettingsService from '../services/companySettingsService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

const getBillNumberSettings = async (req, res) => {
    try {
        const result = await companySettingsService.fetchBillNumberSettings(req.companySettingsData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('companySettingsController: getBillNumberSettings - Exception while fetching bill number settings', { error });
    }
};

const updateBillNumberSettings = async (req, res) => {
    try {
        const result = await companySettingsService.updateBillNumberSettings(req.vendorId, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('companySettingsController: updateBillNumberSettings - Exception while saving bill number settings', { error });
    }
};

const getModuleDisplayNames = async (req, res) => {
    try {
        const result = await companySettingsService.fetchModuleDisplayNames(req.companyMasterData, req.websiteMasterData, req.companySettingsData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('companySettingsController: getModuleDisplayNames - Exception while fetching display names', { error });
    }
};

const updateModuleDisplayNames = async (req, res) => {
    try {
        const result = await companySettingsService.updateModuleDisplayNames(
            req.vendorId, req.companyMasterData, req.websiteMasterData, req.body, req.user._id
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('companySettingsController: updateModuleDisplayNames - Exception while saving display names', { error });
    }
};

export default {
    getBillNumberSettings,
    updateBillNumberSettings,
    getModuleDisplayNames,
    updateModuleDisplayNames
};
