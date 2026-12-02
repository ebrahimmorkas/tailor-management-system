import measurementMasterService from '../services/measurementMasterService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

const FEATURE_FLAG = 'isMeasurementMasterFeatureOn';

// Raw ids never leave the server - only the encoded _id and plain fields.
const formatMeasurement = (measurement) => ({
    _id: common.encodeId(measurement._id),
    name: measurement.name,
    precedence: measurement.precedence,
    status: measurement.status,
    createdAt: measurement.createdAt,
    updatedAt: measurement.updatedAt
});

// Whether this vendor may create/update/delete (the routes enforce it; this
// only lets the UI hide those actions). Read access is already granted here.
const canWrite = (req) => !!(req.websiteMasterData?.[FEATURE_FLAG] && req.companyMasterData?.[FEATURE_FLAG]);

const getMeasurements = async (req, res) => {
    try {
        const result = await measurementMasterService.fetchMeasurements(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { measurements, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            measurements: measurements.map(formatMeasurement),
            pagination,
            usage,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('measurementMasterController: getMeasurements - Exception while fetching measurements', { error });
    }
};

const getMeasurementUsage = async (req, res) => {
    try {
        const result = await measurementMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('measurementMasterController: getMeasurementUsage - Exception while fetching usage', { error });
    }
};

const getMeasurementById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid measurement id.');
        }
        const result = await measurementMasterService.fetchMeasurementById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatMeasurement(result.meta.measurement));
    } catch (error) {
        logger.logException('measurementMasterController: getMeasurementById - Exception while fetching measurement', { error });
    }
};

const createMeasurement = async (req, res) => {
    try {
        const result = await measurementMasterService.createMeasurement(req.vendorId, req.companyMasterData, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatMeasurement(result.meta.measurement));
    } catch (error) {
        logger.logException('measurementMasterController: createMeasurement - Exception while creating measurement', { error });
    }
};

const updateMeasurement = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid measurement id.');
        }
        const result = await measurementMasterService.updateMeasurement(req.vendorId, id, req.body, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatMeasurement(result.meta.measurement));
    } catch (error) {
        logger.logException('measurementMasterController: updateMeasurement - Exception while updating measurement', { error });
    }
};

const moveMeasurement = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid measurement id.');
        }
        const result = await measurementMasterService.moveMeasurement(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('measurementMasterController: moveMeasurement - Exception while moving measurement', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid measurement id.');
        }
        const result = await measurementMasterService.changeMeasurementStatus(req.vendorId, id, status, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException(`measurementMasterController: changeStatus(${status}) - Exception while changing measurement status`, { error });
    }
};

const deleteMeasurement = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid measurement id.');
        }
        const result = await measurementMasterService.deleteMeasurement(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('measurementMasterController: deleteMeasurement - Exception while deleting measurement', { error });
    }
};

export default {
    getMeasurements,
    getMeasurementUsage,
    getMeasurementById,
    createMeasurement,
    updateMeasurement,
    moveMeasurement,
    activateMeasurement: changeStatus('A'),
    deactivateMeasurement: changeStatus('I'),
    deleteMeasurement
};
