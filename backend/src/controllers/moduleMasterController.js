import moduleMasterService from '../services/moduleMasterService.js';
import userAccessService from '../services/userAccessService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Converts a ModuleMaster document into a response-safe object with every
// ObjectId field encoded. getMyAssignedModules never returns a raw document
// (just { code, moduleName, precedence }), so this is only needed for the
// admin catalogue listing.
const formatModuleForResponse = (module) => {
    if (!module) return module;
    const encodeIfSet = (id) => (id ? common.encodeId(id) : id);
    return {
        ...module,
        _id: encodeIfSet(module._id),
        createdBy: encodeIfSet(module.createdBy),
        updatedBy: encodeIfSet(module.updatedBy),
        deletedBy: encodeIfSet(module.deletedBy),
        activeMarkedBy: encodeIfSet(module.activeMarkedBy),
        inActiveMarkedBy: encodeIfSet(module.inActiveMarkedBy)
    };
};

const getAllModulesAdmin = async (req, res) => {
    try {
        const result = await moduleMasterService.fetchAllModulesAdmin();
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        return common.sendSuccess(res, result.statusCode, result.message, result.meta.modules.map(formatModuleForResponse));
    } catch (error) {
        logger.logException('moduleMasterController: getAllModulesAdmin - Exception while fetching modules', { error });
    }
};

// Currently-active modules for the logged-in user's own vendor - what the
// frontend sidebar uses to decide which sections to show/hide - with what
// the user may do in each. Modules open to everyone (Dashboard, My
// Work) count as access, so a staff user with no permission yet still gets in;
// hasAccess false = not even those (the frontend shows the No Access page).
const getMyAssignedModules = async (req, res) => {
    try {
        const staffPermissions = await userAccessService.getRequestPermissions(req);
        const result = await moduleMasterService.fetchAssignedModulesForVendor(req.companyMasterData, req.websiteMasterData, staffPermissions);
        if (!result.isSuccess) {
            return common.sendError(res, result.statusCode, result.message);
        }
        const { modules } = result.meta;
        return common.sendSuccess(res, result.statusCode, result.message, {
            modules,
            isOwner: staffPermissions === null,
            hasAccess: staffPermissions === null || modules.length > 0
        });
    } catch (error) {
        logger.logException('moduleMasterController: getMyAssignedModules - Exception while fetching assigned modules', { error });
    }
};

export default {
    getAllModulesAdmin,
    getMyAssignedModules
};
