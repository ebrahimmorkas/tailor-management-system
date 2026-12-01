import companyMasterService from '../services/companyMasterService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Converts a CompanyMaster document into a response-safe object with every
// ObjectId field encoded. This is a direct DB read, separate from the
// Redis-cached req.companyMasterData that middlewares use internally (which
// must keep holding raw ids).
const formatCompanyMasterForResponse = (companyMaster) => {
    if (!companyMaster) return companyMaster;
    return {
        ...companyMaster,
        _id: companyMaster._id ? common.encodeId(companyMaster._id) : companyMaster._id,
        vendorId: companyMaster.vendorId ? common.encodeId(companyMaster.vendorId) : companyMaster.vendorId,
        assignedModules: (companyMaster.assignedModules || []).map((entry) => ({
            ...entry,
            moduleId: entry.moduleId ? common.encodeId(entry.moduleId) : entry.moduleId
        }))
    };
};

// Effective on/off per feature flag = the vendor's CompanyMaster flag AND the
// platform-wide WebsiteMaster flag of the same name (a flag WebsiteMaster
// doesn't define has no global switch, so only the vendor's applies). The
// admin UI hides anything whose entry here is false.
const buildFeatureAccess = (companyMaster, websiteMaster) => {
    const website = websiteMaster || {};
    const access = {};
    Object.keys(companyMaster).forEach((key) => {
        if (typeof companyMaster[key] !== 'boolean') return;
        access[key] = companyMaster[key] && (typeof website[key] === 'boolean' ? website[key] : true);
    });
    return access;
};

const getCompanyMasterData = async (req, res) => {
    try {
        const companyMasterData = await companyMasterService.fetchCompanyMasterByVendorId(req.vendorId);
        if (!companyMasterData) {
            return common.sendError(res, 404, 'Company master data not found');
        }
        const formatted = formatCompanyMasterForResponse(companyMasterData);
        formatted.featureAccess = buildFeatureAccess(formatted, req.websiteMasterData);
        return common.sendSuccess(res, 200, 'Company master data fetched successfully', formatted);
    } catch (error) {
        logger.logException('Error fetching company master data', { error });
    }
};

export default {
    getCompanyMasterData
};
