import CompanySettings from '../models/CompanySettings.js';
import billNumberService from './billNumberService.js';
import redisService from './redisService.js';
import redisKeys from '../utils/redisKeys.js';
import logger from '../utils/logger.js';
import common from '../utils/common.js';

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

// The bill number settings, from the already-loaded (cached) CompanySettings.
const fetchBillNumberSettings = async (companySettingsData) => {
    try {
        const settings = billNumberService.resolveBillNumberSettings(companySettingsData);
        return common.returnResult(true, 200, 'Bill number settings fetched successfully', {
            settings,
            preview: billNumberService.buildBillNumber(1, settings)
        });
    } catch (err) {
        throw err;
    }
};

// Saves the bill number settings (validated by Joi), creating the vendor's
// CompanySettings document if it has none yet, then drops the cached copy.
const updateBillNumberSettings = async (vendorId, settings, userId) => {
    try {
        const saved = await CompanySettings.findOneAndUpdate(
            { vendorId, status: { $ne: 'D' } },
            {
                $set: { billNumberSettings: settings, updatedBy: userId || null },
                $setOnInsert: { status: 'A', createdBy: userId || null }
            },
            {
                upsert: true,
                returnDocument: 'after',
                runValidators: true,
                lean: true,
                projection: { billNumberSettings: 1 }
            }
        );
        await redisService.del(redisKeys.companySettings(vendorId));

        const resolved = billNumberService.resolveBillNumberSettings(saved);
        return common.returnResult(true, 200, 'Bill number settings saved successfully', {
            settings: resolved,
            preview: billNumberService.buildBillNumber(1, resolved)
        });
    } catch (err) {
        throw err;
    }
};

export default {
    fetchCompanySettingsByVendorId,
    fetchBillNumberSettings,
    updateBillNumberSettings
};
