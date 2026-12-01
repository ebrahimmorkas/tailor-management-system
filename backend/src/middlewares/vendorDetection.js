import Vendor from '../models/Vendor.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

// The domain a request was made on. Normally req.hostname (which, with
// 'trust proxy' on, is the X-Forwarded-Host the frontend host sends). If a
// proxy in between drops that header, the request arrives on the backend's
// own address instead (BACKEND_OWN_HOSTNAME) - only then DEFAULT_VENDOR_DOMAIN
// is used, when it is set.
const resolveRequestDomain = (req) => {
    const hostname = (req.hostname || '').toLowerCase();
    const backendOwnHostname = (process.env.BACKEND_OWN_HOSTNAME || '').trim().toLowerCase();
    const defaultVendorDomain = (process.env.DEFAULT_VENDOR_DOMAIN || '').trim().toLowerCase();

    if (defaultVendorDomain && backendOwnHostname && hostname === backendOwnHostname) {
        return defaultVendorDomain;
    }
    return hostname;
};

// Finds the vendor for the request's domain and puts it on the request as
// req.vendorId / req.vendorData. Every query for vendor data must filter by
// req.vendorId.
const vendorDetection = async (req, res, next) => {
    try {
        const domain = resolveRequestDomain(req);
        const vendor = await Vendor.findOne({ domain, isActive: true, isDeleted: false }).lean();
        if (!vendor) {
            logger.logInfo('Vendor not found for domain', { domain });
            return common.sendError(res, 404, 'Store not found. Please check the domain.');
        }
        req.vendorId = vendor._id;
        req.vendorData = vendor;
        next();
    } catch (error) {
        // Answers the request with a 500 + error reference itself.
        logger.logException('Exception in vendorDetection middleware', error);
    }
};

export default vendorDetection;
