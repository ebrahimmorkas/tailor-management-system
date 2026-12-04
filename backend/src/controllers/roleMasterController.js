import roleMasterService from '../services/roleMasterService.js';
import userAccessService from '../services/userAccessService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

export const FEATURE_FLAG = 'isRoleMasterFeatureOn';

// What this vendor may do in Role Master (the routes enforce it; this only
// lets the UI hide what is not allowed). Read access is already granted when
// this runs: write needs the flag on in both masters.
const canWrite = (req) => {
    try {
        return !!(req.websiteMasterData?.[FEATURE_FLAG] && req.companyMasterData?.[FEATURE_FLAG]);
    } catch (err) {
        throw err;
    }
};

// Raw ids never leave the server.
const formatRole = (role) => {
    try {
        return {
            _id: common.encodeId(role._id),
            roleName: role.roleName,
            description: role.description ?? null,
            modules: role.modules,
            status: role.status,
            createdAt: role.createdAt,
            updatedAt: role.updatedAt
        };
    } catch (err) {
        throw err;
    }
};

const getRoles = async (req, res) => {
    try {
        const result = await roleMasterService.fetchRoles(req.vendorId, req.companyMasterData, req.websiteMasterData, req.query);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { roles, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            roles: roles.map(formatRole),
            pagination,
            usage,
            canWrite: canWrite(req)
        });
    } catch (error) {
        logger.logException('roleMasterController: getRoles - Exception while fetching roles', { error });
    }
};

const getRoleUsage = async (req, res) => {
    try {
        const result = await roleMasterService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('roleMasterController: getRoleUsage - Exception while fetching role usage', { error });
    }
};

const getAssignableModules = async (req, res) => {
    try {
        const result = await roleMasterService.fetchAssignableModules(req.companyMasterData, req.websiteMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.modules);
    } catch (error) {
        logger.logException('roleMasterController: getAssignableModules - Exception while fetching assignable modules', { error });
    }
};

const getRoleById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid role id.');
        }
        const result = await roleMasterService.fetchRoleById(req.vendorId, req.companyMasterData, req.websiteMasterData, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatRole(result.meta.role));
    } catch (error) {
        logger.logException('roleMasterController: getRoleById - Exception while fetching role', { error });
    }
};

// For the "these users will lose access" warning before deactivating / deleting.
const getRoleUsers = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid role id.');
        }
        const result = await roleMasterService.fetchRoleUsers(req.vendorId, req.companyMasterData, req.websiteMasterData, id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('roleMasterController: getRoleUsers - Exception while fetching role users', { error });
    }
};

const createRole = async (req, res) => {
    try {
        // A staff user may only give permissions they hold (null = owner).
        const editorPermissions = await userAccessService.getRequestPermissions(req);
        const result = await roleMasterService.createRole(req.vendorId, req.companyMasterData, req.websiteMasterData, req.body, req.user._id, editorPermissions);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatRole(result.meta.role));
    } catch (error) {
        logger.logException('roleMasterController: createRole - Exception while creating role', { error });
    }
};

const updateRole = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid role id.');
        }
        const editorPermissions = await userAccessService.getRequestPermissions(req);
        const result = await roleMasterService.updateRole(req.vendorId, req.companyMasterData, req.websiteMasterData, id, req.body, req.user._id, editorPermissions);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            role: formatRole(result.meta.role),
            affectedUsers: result.meta.affectedUsers
        });
    } catch (error) {
        logger.logException('roleMasterController: updateRole - Exception while updating role', { error });
    }
};

const deleteRole = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid role id.');
        }
        const result = await roleMasterService.deleteRole(req.vendorId, id, req.user._id);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (error) {
        logger.logException('roleMasterController: deleteRole - Exception while deleting role', { error });
    }
};

export default {
    getRoles,
    getRoleUsage,
    getAssignableModules,
    getRoleById,
    getRoleUsers,
    createRole,
    updateRole,
    deleteRole
};
