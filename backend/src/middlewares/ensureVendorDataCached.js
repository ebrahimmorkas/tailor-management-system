import redisService from '../services/redisService.js';
import redisKeys from '../utils/redisKeys.js';
import companySettingsService from '../services/companySettingsService.js';
import companyMasterService from '../services/companyMasterService.js';
import websiteMasterService from '../services/websiteMasterService.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// Loads the three configuration documents every request needs - once per
// request, through Redis - and puts them on the request:
//   req.websiteMasterData   platform-wide switches
//   req.companyMasterData   what this vendor has bought
//   req.companySettingsData this vendor's own settings (may be null)
// Must run after vendorDetection.
const ensureVendorDataCached = async (req, res, next) => {
    try {
        const vendorId = req.vendorId;
        if (!vendorId) {
            logger.logInfo('Vendor ID not found');
            return common.sendError(res, 400, 'Vendor identification failed');
        }

        const companySettingsData = await redisService.getOrSet(
            redisKeys.companySettings(vendorId),
            async () => await companySettingsService.fetchCompanySettingsByVendorId(vendorId),
            3600
        );

        const websiteMasterData = await redisService.getOrSet(
            redisKeys.websiteMaster(),
            async () => await websiteMasterService.fetchWebsiteMasterData(),
            3600
        );

        if (!websiteMasterData) {
            return common.sendError(res, 500, 'Failed to load platform configuration');
        }

        const companyMasterData = await redisService.getOrSet(
            redisKeys.companyMaster(vendorId),
            async () => await companyMasterService.fetchCompanyMasterByVendorId(vendorId),
            3600
        );

        if (!companyMasterData) {
            return common.sendError(res, 500, 'Failed to load vendor configuration');
        }

        req.companySettingsData = companySettingsData;
        req.websiteMasterData = websiteMasterData;
        req.companyMasterData = companyMasterData;
        next();
    } catch (error) {
        // Answers the request with a 500 + error reference itself.
        logger.logException('Exception in ensureVendorDataCached middleware', error);
    }
};

export default ensureVendorDataCached;
