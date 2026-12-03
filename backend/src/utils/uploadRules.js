import path from 'node:path';
import { AREA_CONFIG, SUPPORTED_FORMATS } from '../constants/storageConstants.js';

// Upload rules shared by middlewares/storageUpload.js (checked while the file
// arrives) and services/mediaUploadService.js (checked again before storing).

// The extension of an uploaded file name: lowercase, no dot ('' when none).
export const getExtension = (originalName) => {
    try {
        return path.extname(String(originalName || '')).slice(1).toLowerCase();
    } catch (err) {
        throw err;
    }
};

// This area's allowed extensions: WebsiteMaster's list, limited to the
// formats the code can actually check.
export const getAllowedFormats = (area, websiteMasterData) => {
    try {
        const configured = websiteMasterData?.[AREA_CONFIG[area].allowedFormats];
        if (!Array.isArray(configured)) return [];
        const supported = SUPPORTED_FORMATS[area];
        return [...new Set(configured.map((format) => String(format).toLowerCase()))]
            .filter((format) => Object.hasOwn(supported, format));
    } catch (err) {
        throw err;
    }
};

// The vendor's size limit in MB, or null when it isn't a positive number.
export const getMaxSizeMB = (companyMasterData, maxSizeField) => {
    try {
        const value = Number(companyMasterData?.[maxSizeField]);
        return Number.isFinite(value) && value > 0 ? value : null;
    } catch (err) {
        throw err;
    }
};

// The most files of one kind a vendor may attach to one record:
// CompanyMaster[maxCountField] when it is a whole number >= 0, otherwise
// fallback (a CompanyMaster written before the field existed). Never above
// hardMax.
export const getMaxCount = (companyMasterData, maxCountField, fallback, hardMax) => {
    try {
        const value = companyMasterData?.[maxCountField];
        const count = Number.isInteger(value) && value >= 0 ? value : fallback;
        return Math.min(count, hardMax);
    } catch (err) {
        throw err;
    }
};

// 'image' -> 'Image', for messages.
export const getAreaTitle = (area) => {
    try {
        const label = AREA_CONFIG[area].label;
        return `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
    } catch (err) {
        throw err;
    }
};
