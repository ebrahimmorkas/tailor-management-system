import common from '../utils/common.js';
import logger from '../utils/logger.js';

// Route-level feature gate. Must run after ensureVendorDataCached.
//   checkFeatureAccess('isXFeatureOn', 'read')  - WebsiteMaster flag only:
//       platform off -> nobody can even read; vendor off -> still readable.
//   checkFeatureAccess('isXFeatureOn', 'write') - WebsiteMaster AND
//       CompanyMaster flag (checkFeatureOnOrOff).
const checkFeatureAccess = (flag, mode = 'write') => {
    return async (req, res, next) => {
        try {
            const websiteMasterData = req.websiteMasterData;

            if (mode === 'read') {
                if (!websiteMasterData || !websiteMasterData[flag]) {
                    return common.sendError(res, 403, websiteMasterData?.temporaryFeatureOffMessage
                        || 'This feature is temporarily unavailable. Please check back later.');
                }
                return next();
            }

            const result = await common.checkFeatureOnOrOff(req.vendorId, websiteMasterData, req.companyMasterData, flag);
            if (!result.isSuccess) {
                return common.sendError(res, result.statusCode, result.message);
            }
            next();
        } catch (error) {
            // Answers the request with a 500 + error reference itself.
            logger.logException('Exception in checkFeatureAccess middleware', { flag, mode, error });
        }
    };
};

export default checkFeatureAccess;
