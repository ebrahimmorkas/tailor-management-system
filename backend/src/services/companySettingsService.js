import CompanySettings from '../models/CompanySettings.js';
import logger from '../utils/logger.js';

// This vendor's CompanySettings (plain object), or null.
// Normally read through ensureVendorDataCached (Redis-cached), not directly.
// Anything that changes CompanySettings must afterwards call
// redisService.del(redisKeys.companySettings(vendorId)) so the next request
// sees the change instead of the cached copy.
const fetchCompanySettingsByVendorId = async (vendorId) => {
    try {
        logger.logDebug('Fetching company settings from DB', { vendorId });
        const settings = await CompanySettings.findOne({ vendorId, status: { $ne: 'D' } }).lean();
        if (!settings) {
            logger.logDebug('Company settings not found', { vendorId });
            return null;
        }
        return settings;
    } catch (err) {
        throw err;
    }
};

export default {
    fetchCompanySettingsByVendorId
};
