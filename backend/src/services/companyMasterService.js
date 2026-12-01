import CompanyMaster from '../models/CompanyMaster.js';
import logger from '../utils/logger.js';

// This vendor's CompanyMaster (plain object), or null.
// Normally read through ensureVendorDataCached (Redis-cached), not directly.
const fetchCompanyMasterByVendorId = async (vendorId) => {
    try {
        logger.logDebug('Fetching company master data from DB', { vendorId });
        const companyMasterData = await CompanyMaster.findOne({ vendorId, status: 'A' }).lean();
        if (!companyMasterData) {
            logger.logWarning('Company master data not found', { vendorId });
            return null;
        }
        return companyMasterData;
    } catch (err) {
        throw err;
    }
};

export default {
    fetchCompanyMasterByVendorId
};
