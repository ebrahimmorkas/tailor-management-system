import flowMasterService from '../services/flowMasterService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isFlowMasterFeatureOn';

// One step with its work as it is now:
//   linked: false - written before steps were works; the vendor must pick
//                   the work again (workId null)
//   workStatus    - 'A' / 'I', or 'D' when the work was deleted
const formatStep = (step) => {
    try {
        const work = step.work || null;
        return {
            workId: step.workId ? common.encodeId(step.workId) : null,
            name: work?.name || step.name,
            workLocation: work?.workLocation || null,
            workStatus: work?.status || (step.workId ? 'D' : null),
            linked: !!step.workId
        };
    } catch (err) {
        throw err;
    }
};

// Decodes the steps' work ids; null when any is invalid.
const decodeSteps = (steps) => {
    try {
        const decoded = steps.map((step) => ({ workId: common.tryDecodeId(step.workId) }));
        return decoded.every((step) => step.workId) ? decoded : null;
    } catch (err) {
        throw err;
    }
};

// Raw ids never leave the server - only the encoded _id and plain fields.
const formatFlow = (flow) => {
    try {
        return {
            _id: common.encodeId(flow._id),
            name: flow.name,
            code: flow.code,
            description: flow.description ?? null,
            precedence: flow.precedence,
            isDefault: !!flow.isDefault,
            // In order: steps[0] is the first step.
            steps: (flow.steps || []).map(formatStep),
            status: flow.status,
            createdAt: flow.createdAt,
            updatedAt: flow.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

// Whether this vendor may create/update/move/status/delete (the routes
// enforce it; this only lets the UI hide those actions). Read access is
// already granted here.
const canWrite = (req) => {
    try {
        return !!(req.websiteMasterData?.[FEATURE_FLAG] && req.companyMasterData?.[FEATURE_FLAG]);
    } catch (err) {
        throw err;
    }
};

const getFlows = async (req, res) => {
    try {
        const result = await flowMasterService.fetchFlows(req.vendorId, req.companyMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { flows, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            flows: flows.map(formatFlow),
            pagination,
            usage,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('flowMasterController: getFlows - Exception while fetching flows', { error });
    }
};

const getFlowUsage = async (req, res) => {
    try {
        const result = await flowMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('flowMasterController: getFlowUsage - Exception while fetching usage', { error });
    }
};

const getFlowById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid flow id.');
        }
        const result = await flowMasterService.fetchFlowById(req.vendorId, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatFlow(result.meta.flow));
    } catch (error) {
        logger.logException('flowMasterController: getFlowById - Exception while fetching flow', { error });
    }
};

const getWorkOptions = async (req, res) => {
    try {
        const result = await flowMasterService.fetchWorkOptions(req.vendorId);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            works: result.meta.works.map((work) => ({
                _id: common.encodeId(work._id),
                name: work.name,
                workLocation: work.workLocation,
                status: work.status
            }))
        });
    } catch (error) {
        logger.logException('flowMasterController: getWorkOptions - Exception while fetching works', { error });
    }
};

const INVALID_STEPS_MESSAGE = 'A work picked for a step is invalid. Pick the works again and save.';

const createFlow = async (req, res) => {
    try {
        const steps = decodeSteps(req.body.steps);
        if (!steps) {
            return common.sendError(res, 400, INVALID_STEPS_MESSAGE);
        }
        const result = await flowMasterService.createFlow(req.vendorId, req.companyMasterData, { ...req.body, steps }, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatFlow(result.meta.flow));
    } catch (error) {
        logger.logException('flowMasterController: createFlow - Exception while creating flow', { error });
    }
};

const updateFlow = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid flow id.');
        }
        const steps = decodeSteps(req.body.steps);
        if (!steps) {
            return common.sendError(res, 400, INVALID_STEPS_MESSAGE);
        }
        const result = await flowMasterService.updateFlow(req.vendorId, id, { ...req.body, steps }, req.user._id, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatFlow(result.meta.flow));
    } catch (error) {
        logger.logException('flowMasterController: updateFlow - Exception while updating flow', { error });
    }
};

const setDefaultFlow = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid flow id.');
        }
        const result = await flowMasterService.setDefaultFlow(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('flowMasterController: setDefaultFlow - Exception while setting the default flow', { error });
    }
};

const moveFlow = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid flow id.');
        }
        const result = await flowMasterService.moveFlow(req.vendorId, id, req.body.direction, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('flowMasterController: moveFlow - Exception while moving flow', { error });
    }
};

// Factory for activate ('A') / deactivate ('I').
const changeStatus = (status) => {
    try {
        return async (req, res) => {
            try {
                const id = common.tryDecodeId(req.params.id);
                if (!id) {
                    return common.sendError(res, 400, 'Invalid flow id.');
                }
                const result = await flowMasterService.changeFlowStatus(req.vendorId, id, status, req.user._id);
                if (!result.isSuccess) {
                    return common.sendError(res, result.statusCode, result.message);
                }
                return common.sendSuccess(res, result.statusCode, result.message, result.meta);
            } catch (error) {
                logger.logException(`flowMasterController: changeStatus(${status}) - Exception while changing flow status`, { error });
            }
        };
    } catch (error) {
        logger.logException('flowMasterController: changeStatus - Exception while building the handler', { error });
    }
};

const deleteFlow = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid flow id.');
        }
        const result = await flowMasterService.deleteFlow(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message);
    } catch (error) {
        logger.logException('flowMasterController: deleteFlow - Exception while deleting flow', { error });
    }
};

export default {
    getWorkOptions,
    getFlows,
    getFlowUsage,
    getFlowById,
    createFlow,
    updateFlow,
    setDefaultFlow,
    moveFlow,
    activateFlow: changeStatus('A'),
    deactivateFlow: changeStatus('I'),
    deleteFlow
};
