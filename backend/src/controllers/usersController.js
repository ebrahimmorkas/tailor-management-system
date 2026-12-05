import usersService from '../services/usersService.js';
import userAccessService from '../services/userAccessService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Raw ids never leave the server.
const formatUser = (user) => {
    try {
        return {
            ...user,
            _id: common.encodeId(user._id),
            roles: user.roles.map((role) => ({ ...role, roleId: common.encodeId(role.roleId) })),
            designations: (user.designations || []).map((designation) => ({
                ...designation,
                designationId: common.encodeId(designation.designationId)
            }))
        };
    } catch (err) {
        throw err;
    }
};

// Role ids in the body arrive encoded. null = one of them is not a valid id.
const decodeRoleIds = (roles) => {
    try {
        const decoded = [];
        for (const role of roles || []) {
            const roleId = common.tryDecodeId(role.roleId);
            if (!roleId || !common.validateObjectId(roleId).valid) return null;
            decoded.push({ ...role, roleId });
        }
        return decoded;
    } catch (err) {
        throw err;
    }
};

// Designation ids in the body arrive encoded. undefined stays undefined
// (= keep the user's designations); null = one of them is not a valid id.
const decodeDesignationIds = (ids) => {
    try {
        if (ids === undefined) return undefined;
        return decodeIds(ids);
    } catch (err) {
        throw err;
    }
};

// One encoded id from a list filter: '' = no filter (null); false = invalid.
const decodeFilterId = (encodedId) => {
    try {
        if (!encodedId) return null;
        const id = common.tryDecodeId(encodedId);
        return id && common.validateObjectId(id).valid ? id : false;
    } catch (err) {
        throw err;
    }
};

// Encoded ids -> raw ids. null = one of them is not a valid id.
const decodeIds = (ids) => {
    try {
        const decoded = ids.map((id) => common.tryDecodeId(id));
        return decoded.every((id) => id && common.validateObjectId(id).valid) ? decoded : null;
    } catch (err) {
        throw err;
    }
};

// What the signed-in user may do here (the routes enforce it; this only lets
// the UI hide what is not allowed). Read access is already granted when this
// runs: writes also need Role Master switched on for the vendor.
const buildAbilities = (req, permissions) => {
    try {
        const writable = usersService.isWriteEnabled(req.companyMasterData, req.websiteMasterData);
        const can = (permission) => writable && userAccessService.hasPermission(permissions, 'USERS', permission);
        return {
            canWrite: writable,
            canCreate: can('create'),
            canEdit: can('edit'),
            canDelete: can('delete'),
            canChangeStatus: can('changeStatus')
        };
    } catch (err) {
        throw err;
    }
};

const getUsers = async (req, res) => {
    try {
        const roleId = decodeFilterId(req.query.roleId);
        if (roleId === false) {
            return common.sendError(res, 400, 'Invalid role.');
        }
        const designationId = decodeFilterId(req.query.designationId);
        if (designationId === false) {
            return common.sendError(res, 400, 'Invalid designation.');
        }
        const permissions = await userAccessService.getRequestPermissions(req);
        const result = await usersService.fetchUsers(
            req.vendorId, req.companyMasterData, req.websiteMasterData,
            { ...req.query, roleId, designationId }, req.user._id, permissions
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { users, pagination, usage } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            users: users.map(formatUser),
            pagination,
            usage,
            ...buildAbilities(req, permissions)
        });
    } catch (error) {
        logger.logException('usersController: getUsers - Exception while fetching users', { error });
    }
};

const getUserUsage = async (req, res) => {
    try {
        const result = await usersService.fetchUsage(req.vendorId, req.companyMasterData);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.usage);
    } catch (error) {
        logger.logException('usersController: getUserUsage - Exception while fetching user usage', { error });
    }
};

const getUserFormOptions = async (req, res) => {
    try {
        const permissions = await userAccessService.getRequestPermissions(req);
        const result = await usersService.fetchFormOptions(req.vendorId, req.companyMasterData, req.websiteMasterData, permissions);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, {
            ...result.meta,
            roles: result.meta.roles.map((role) => ({ ...role, roleId: common.encodeId(role.roleId) })),
            designations: result.meta.designations.map((designation) => ({
                ...designation,
                designationId: common.encodeId(designation.designationId)
            }))
        });
    } catch (error) {
        logger.logException('usersController: getUserFormOptions - Exception while fetching user form options', { error });
    }
};

const getUserById = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid user id.');
        }
        const permissions = await userAccessService.getRequestPermissions(req);
        const result = await usersService.fetchUserById(req.vendorId, req.companyMasterData, req.websiteMasterData, id, req.user._id, permissions);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatUser(result.meta.user));
    } catch (error) {
        logger.logException('usersController: getUserById - Exception while fetching user', { error });
    }
};

const createUser = async (req, res) => {
    try {
        const roles = decodeRoleIds(req.body.roles);
        if (!roles) {
            return common.sendError(res, 400, 'One of the selected roles is invalid.');
        }
        const designationIds = decodeDesignationIds(req.body.designationIds);
        if (designationIds === null) {
            return common.sendError(res, 400, 'One of the selected designations is invalid.');
        }
        // A staff user may only give permissions they hold (null = owner).
        const permissions = await userAccessService.getRequestPermissions(req);
        const result = await usersService.createUser(
            req.vendorId, req.companyMasterData, req.websiteMasterData,
            { ...req.body, roles, designationIds }, req.user._id, permissions
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatUser(result.meta.user));
    } catch (error) {
        logger.logException('usersController: createUser - Exception while creating user', { error });
    }
};

const updateUser = async (req, res) => {
    try {
        const id = common.tryDecodeId(req.params.id);
        if (!id) {
            return common.sendError(res, 400, 'Invalid user id.');
        }
        const roles = decodeRoleIds(req.body.roles);
        if (!roles) {
            return common.sendError(res, 400, 'One of the selected roles is invalid.');
        }
        const designationIds = decodeDesignationIds(req.body.designationIds);
        if (designationIds === null) {
            return common.sendError(res, 400, 'One of the selected designations is invalid.');
        }
        const permissions = await userAccessService.getRequestPermissions(req);
        const result = await usersService.updateUser(
            req.vendorId, req.companyMasterData, req.websiteMasterData,
            id, { ...req.body, roles, designationIds }, req.user._id, permissions
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, formatUser(result.meta.user));
    } catch (error) {
        logger.logException('usersController: updateUser - Exception while updating user', { error });
    }
};

// Shared by the single and bulk status routes.
const respondStatusChange = async (req, res, encodedIds, status) => {
    try {
        const ids = decodeIds(encodedIds);
        if (!ids) {
            return common.sendError(res, 400, 'Invalid user id.');
        }
        const permissions = await userAccessService.getRequestPermissions(req);
        const result = await usersService.changeUsersStatus(
            req.vendorId, req.companyMasterData, req.websiteMasterData,
            ids, status, req.user._id, permissions
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (err) {
        throw err;
    }
};

const respondDelete = async (req, res, encodedIds) => {
    try {
        const ids = decodeIds(encodedIds);
        if (!ids) {
            return common.sendError(res, 400, 'Invalid user id.');
        }
        const permissions = await userAccessService.getRequestPermissions(req);
        const result = await usersService.deleteUsers(
            req.vendorId, req.companyMasterData, req.websiteMasterData,
            ids, req.user._id, permissions
        );
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta);
    } catch (err) {
        throw err;
    }
};

const activateUser = async (req, res) => {
    try {
        return await respondStatusChange(req, res, [req.params.id], 'A');
    } catch (error) {
        logger.logException('usersController: activateUser - Exception while activating user', { error });
    }
};

const deactivateUser = async (req, res) => {
    try {
        return await respondStatusChange(req, res, [req.params.id], 'I');
    } catch (error) {
        logger.logException('usersController: deactivateUser - Exception while deactivating user', { error });
    }
};

const deleteUser = async (req, res) => {
    try {
        return await respondDelete(req, res, [req.params.id]);
    } catch (error) {
        logger.logException('usersController: deleteUser - Exception while deleting user', { error });
    }
};

const bulkActivateUsers = async (req, res) => {
    try {
        return await respondStatusChange(req, res, req.body.ids, 'A');
    } catch (error) {
        logger.logException('usersController: bulkActivateUsers - Exception while activating users', { error });
    }
};

const bulkDeactivateUsers = async (req, res) => {
    try {
        return await respondStatusChange(req, res, req.body.ids, 'I');
    } catch (error) {
        logger.logException('usersController: bulkDeactivateUsers - Exception while deactivating users', { error });
    }
};

const bulkDeleteUsers = async (req, res) => {
    try {
        return await respondDelete(req, res, req.body.ids);
    } catch (error) {
        logger.logException('usersController: bulkDeleteUsers - Exception while deleting users', { error });
    }
};

export default {
    getUsers,
    getUserUsage,
    getUserFormOptions,
    getUserById,
    createUser,
    updateUser,
    activateUser,
    deactivateUser,
    deleteUser,
    bulkActivateUsers,
    bulkDeactivateUsers,
    bulkDeleteUsers
};
