import moduleMasterService from '../services/moduleMasterService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Factory - the module code is fixed per route, e.g.:
//   router.post('/x', authenticate, authorize('admin'), checkModuleAssigned('ORDERS'), controller);
// Must run after vendorDetection + ensureVendorDataCached, since it reads
// req.companyMasterData off the request rather than re-fetching it.
const checkModuleAssigned = (code) => {
    return async (req, res, next) => {
        try {
            const companyMasterData = req.companyMasterData;
            if (!companyMasterData) {
                logger.logWarning('checkModuleAssigned - companyMasterData missing on request', { code });
                return common.sendError(res, 500, 'Failed to load vendor configuration');
            }

            const moduleResult = await moduleMasterService.fetchModuleByCode(code);
            if (!moduleResult.isSuccess) {
                return common.sendError(res, moduleResult.statusCode, moduleResult.message);
            }

            const module = moduleResult.meta.module;
            const assignedModules = companyMasterData.assignedModules || [];
            const assignment = assignedModules.find(
                (entry) => entry.moduleId && entry.moduleId.toString() === module._id.toString()
            );

            if (!moduleMasterService.isAssignmentActive(assignment)) {
                const reason = !assignment
                    ? 'is not assigned to your account'
                    : assignment.revokedAt
                        ? 'has been revoked for your account'
                        : assignment.expiryDate && new Date() > new Date(assignment.expiryDate)
                            ? 'has expired for your account'
                            : 'is not active yet for your account';
                return common.sendError(res, 403, `The "${module.moduleName}" module ${reason}.`);
            }

            req.moduleAssignment = assignment;
            next();
        } catch (error) {
            // Answers the request with a 500 + error reference itself.
            logger.logException('Exception in checkModuleAssigned middleware', error);
        }
    };
};

export default checkModuleAssigned;
