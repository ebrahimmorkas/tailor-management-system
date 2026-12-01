import WebsiteMaster from '../models/WebsiteMaster.js';
import logger from '../utils/logger.js';

// The single, platform-wide WebsiteMaster document (plain object), or null.
// Normally read through ensureVendorDataCached (Redis-cached), not directly.
const fetchWebsiteMasterData = async () => {
    try {
        logger.logDebug('Fetching website master data from DB');
        const websiteMasterData = await WebsiteMaster.findOne({ status: 'A' }).lean();
        if (!websiteMasterData) {
            logger.logWarning('Website master data not found');
            return null;
        }
        return websiteMasterData;
    } catch (err) {
        logger.logWarning('Exception while fetching the website master data from DB in service', { err });
        return null;
    }
};

export default {
    fetchWebsiteMasterData
};
