import CompanySettings, { MODULE_DISPLAY_NAMES } from '../models/CompanySettings.js';
import billNumberService from './billNumberService.js';
import orderNumberService from './orderNumberService.js';
import moduleMasterService from './moduleMasterService.js';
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

// Saves one kind of number settings (bill / order number; validated by
// Joi), creating the vendor's CompanySettings document if it has none yet,
// then drops the cached copy. @returns the saved document (that field only)
const saveNumberSettings = async (vendorId, field, settings, userId) => {
    try {
        const saved = await CompanySettings.findOneAndUpdate(
            { vendorId, status: { $ne: 'D' } },
            {
                $set: { [field]: settings, updatedBy: userId || null },
                $setOnInsert: { status: 'A', createdBy: userId || null }
            },
            {
                upsert: true,
                returnDocument: 'after',
                runValidators: true,
                lean: true,
                projection: { [field]: 1 }
            }
        );
        await redisService.del(redisKeys.companySettings(vendorId));
        return saved;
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

// Saves the bill number settings.
const updateBillNumberSettings = async (vendorId, settings, userId) => {
    try {
        const saved = await saveNumberSettings(vendorId, 'billNumberSettings', settings, userId);
        const resolved = billNumberService.resolveBillNumberSettings(saved);
        return common.returnResult(true, 200, 'Bill number settings saved successfully', {
            settings: resolved,
            preview: billNumberService.buildBillNumber(1, resolved)
        });
    } catch (err) {
        throw err;
    }
};

// The order number settings, from the already-loaded (cached) CompanySettings.
const fetchOrderNumberSettings = async (companySettingsData) => {
    try {
        const settings = orderNumberService.resolveOrderNumberSettings(companySettingsData);
        return common.returnResult(true, 200, 'Order number settings fetched successfully', {
            settings,
            preview: orderNumberService.buildOrderNumber(1, settings)
        });
    } catch (err) {
        throw err;
    }
};

const updateOrderNumberSettings = async (vendorId, settings, userId) => {
    try {
        const saved = await saveNumberSettings(vendorId, 'orderNumberSettings', settings, userId);
        const resolved = orderNumberService.resolveOrderNumberSettings(saved);
        return common.returnResult(true, 200, 'Order number settings saved successfully', {
            settings: resolved,
            preview: orderNumberService.buildOrderNumber(1, resolved)
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Module display names (CompanySettings.<module>DisplayName, see
// MODULE_DISPLAY_NAMES). A name can be seen / changed only while its module
// is assigned to the vendor AND fully on (WebsiteMaster and CompanyMaster
// flag) - otherwise it is hidden.
// ---------------------------------------------------------------------------

// The saved name, or the default when none was saved (or the document
// predates the field). For other modules (e.g. Create Order) as well.
const resolveDisplayName = (companySettingsData, field) => {
    try {
        const entry = MODULE_DISPLAY_NAMES.find((item) => item.field === field);
        if (!entry) return null;
        const saved = companySettingsData?.[field];
        return typeof saved === 'string' && saved.trim() ? saved : entry.defaultValue;
    } catch (err) {
        throw err;
    }
};

// MODULE_DISPLAY_NAMES entries whose module this vendor has on right now.
const fetchEnabledDisplayNameEntries = async (companyMasterData, websiteMasterData) => {
    try {
        const visible = await moduleMasterService.fetchVisibleModulesForVendor(companyMasterData, websiteMasterData);
        if (!visible.isSuccess) return { error: visible };
        const visibleCodes = new Set(visible.meta.modules.map((module) => module.code));
        const entries = MODULE_DISPLAY_NAMES.filter(({ moduleCode }) => visibleCodes.has(moduleCode)
            && moduleMasterService.isModuleFeatureEnabled(moduleCode, websiteMasterData, companyMasterData));
        return { entries };
    } catch (err) {
        throw err;
    }
};

const describeDisplayNames = (entries, companySettingsData) => {
    try {
        return entries.map(({ field, moduleCode, label, defaultValue }) => ({
            field,
            moduleCode,
            label,
            defaultValue,
            value: resolveDisplayName(companySettingsData, field)
        }));
    } catch (err) {
        throw err;
    }
};

/**
 * The display names this vendor can set right now (empty = none: the
 * section is hidden).
 * @returns returnResult - meta.fields [{ field, moduleCode, label, defaultValue, value }]
 */
const fetchModuleDisplayNames = async (companyMasterData, websiteMasterData, companySettingsData) => {
    try {
        const enabled = await fetchEnabledDisplayNameEntries(companyMasterData, websiteMasterData);
        if (enabled.error) return enabled.error;
        return common.returnResult(true, 200, 'Display names fetched successfully', {
            fields: describeDisplayNames(enabled.entries, companySettingsData)
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Saves the display names sent (validated by Joi). A name whose module is not
 * on for the vendor is refused (403) and nothing is saved.
 * @returns returnResult - meta.fields (as fetchModuleDisplayNames)
 */
const updateModuleDisplayNames = async (vendorId, companyMasterData, websiteMasterData, names, userId) => {
    try {
        const enabled = await fetchEnabledDisplayNameEntries(companyMasterData, websiteMasterData);
        if (enabled.error) return enabled.error;
        const allowed = new Set(enabled.entries.map(({ field }) => field));

        const changes = {};
        for (const { field, label } of MODULE_DISPLAY_NAMES) {
            if (names[field] === undefined) continue;
            if (!allowed.has(field)) {
                return common.returnResult(false, 403, `The ${label.toLowerCase()} is not available for your account.`);
            }
            changes[field] = names[field];
        }
        if (Object.keys(changes).length === 0) return common.returnResult(false, 400, 'Send at least one display name.');

        const saved = await CompanySettings.findOneAndUpdate(
            { vendorId, status: { $ne: 'D' } },
            {
                $set: { ...changes, updatedBy: userId || null },
                $setOnInsert: { status: 'A', createdBy: userId || null }
            },
            {
                upsert: true,
                returnDocument: 'after',
                runValidators: true,
                lean: true,
                projection: Object.fromEntries(MODULE_DISPLAY_NAMES.map(({ field }) => [field, 1]))
            }
        );
        await redisService.del(redisKeys.companySettings(vendorId));

        return common.returnResult(true, 200, 'Display names saved successfully', {
            fields: describeDisplayNames(enabled.entries, saved)
        });
    } catch (err) {
        throw err;
    }
};

// ---------------------------------------------------------------------------
// Fabric roll sizes (CompanySettings.fabricRollSizes): the meters per roll
// Fabric Master stock rows pick from. Seen while the FABRIC_MASTER module is
// assigned and on platform-wide; changed only while it is fully on for the
// vendor (WebsiteMaster AND CompanyMaster flag) - the same rule as writing a
// fabric.
// ---------------------------------------------------------------------------

const FABRIC_MODULE = 'FABRIC_MASTER';

// The saved sizes, smallest first ([] when none / the document predates the field).
const resolveFabricRollSizes = (companySettingsData) => {
    try {
        const sizes = companySettingsData?.fabricRollSizes;
        return Array.isArray(sizes) ? [...sizes].sort((a, b) => a - b) : [];
    } catch (err) {
        throw err;
    }
};

// { available, canEdit } of the roll sizes for this vendor right now.
const fabricRollSizeAccess = async (companyMasterData, websiteMasterData) => {
    try {
        const visible = await moduleMasterService.fetchVisibleModulesForVendor(companyMasterData, websiteMasterData);
        if (!visible.isSuccess) return { error: visible };
        const available = visible.meta.modules.some((module) => module.code === FABRIC_MODULE);
        const canEdit = available && moduleMasterService.isModuleFeatureEnabled(FABRIC_MODULE, websiteMasterData, companyMasterData);
        return { available, canEdit };
    } catch (err) {
        throw err;
    }
};

/**
 * @returns returnResult - meta { available, canEdit, rollSizes }. available
 *   false = Fabric Master is not on for this vendor: hide the section.
 */
const fetchFabricRollSizes = async (companyMasterData, websiteMasterData, companySettingsData) => {
    try {
        const access = await fabricRollSizeAccess(companyMasterData, websiteMasterData);
        if (access.error) return access.error;
        return common.returnResult(true, 200, 'Fabric roll sizes fetched successfully', {
            available: access.available,
            canEdit: access.canEdit,
            rollSizes: access.available ? resolveFabricRollSizes(companySettingsData) : []
        });
    } catch (err) {
        throw err;
    }
};

/**
 * Replaces the whole list (validated by Joi: sizes >= 1, at most 2 decimals,
 * no duplicates), stored smallest first. Fabrics that already have stock of a
 * removed size keep it.
 * @returns returnResult - meta as fetchFabricRollSizes
 */
const updateFabricRollSizes = async (vendorId, companyMasterData, websiteMasterData, rollSizes, userId) => {
    try {
        const access = await fabricRollSizeAccess(companyMasterData, websiteMasterData);
        if (access.error) return access.error;
        if (!access.available) return common.returnResult(false, 403, 'Fabric roll sizes are not available for your account.');
        if (!access.canEdit) return common.returnResult(false, 403, 'Fabric Master is read-only for your account, so its roll sizes cannot be changed.');

        const sorted = [...rollSizes].sort((a, b) => a - b);
        const saved = await CompanySettings.findOneAndUpdate(
            { vendorId, status: { $ne: 'D' } },
            {
                $set: { fabricRollSizes: sorted, updatedBy: userId || null },
                $setOnInsert: { status: 'A', createdBy: userId || null }
            },
            {
                upsert: true,
                returnDocument: 'after',
                runValidators: true,
                lean: true,
                projection: { fabricRollSizes: 1 }
            }
        );
        await redisService.del(redisKeys.companySettings(vendorId));

        return common.returnResult(true, 200, 'Fabric roll sizes saved successfully', {
            available: true,
            canEdit: true,
            rollSizes: resolveFabricRollSizes(saved)
        });
    } catch (err) {
        throw err;
    }
};

export default {
    resolveFabricRollSizes,
    fetchFabricRollSizes,
    updateFabricRollSizes,
    fetchCompanySettingsByVendorId,
    fetchBillNumberSettings,
    updateBillNumberSettings,
    fetchOrderNumberSettings,
    updateOrderNumberSettings,
    resolveDisplayName,
    fetchModuleDisplayNames,
    updateModuleDisplayNames
};
