import path from 'node:path';
import { AREA_CONFIG, SUPPORTED_FORMATS, STORAGE_AREAS, UNLIMITED_SIZE_CEILING_MB } from '../constants/storageConstants.js';
import {
    DEFAULT_FABRIC_IMAGE_SIZE_MB,
    DEFAULT_FABRIC_IMAGES_ALLOWED
} from '../models/FabricMaster.js';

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

// CompanyMaster upload-limit fields where null means "no limit" and a
// missing field (a CompanyMaster written before it existed) means the plan
// default given here. Every other limit field keeps the older meaning: null
// size = uploads not set up, missing count = the module's fallback.
//   field -> the default used when the field is missing
export const OPEN_LIMIT_FIELDS = Object.freeze({
    sizeOfImagesAllowedInFabricMaster: DEFAULT_FABRIC_IMAGE_SIZE_MB,
    numberOfImagesAllowedInFabricMaster: DEFAULT_FABRIC_IMAGES_ALLOWED
});

// CompanyMaster[field] as stored, with OPEN_LIMIT_FIELDS' missing -> default.
// { unlimited: true } when the field is an open one set to null.
const readLimit = (companyMasterData, field) => {
    try {
        const value = companyMasterData?.[field];
        if (!Object.hasOwn(OPEN_LIMIT_FIELDS, field)) return { value };
        if (value === null) return { unlimited: true };
        if (value === undefined) return { value: OPEN_LIMIT_FIELDS[field] };
        return { value };
    } catch (err) {
        throw err;
    }
};

// The vendor's size limit in MB, or null when it isn't a positive number
// (uploads not set up). An open field set to null ("no limit") gives the
// area's safety ceiling (UNLIMITED_SIZE_CEILING_MB).
export const getMaxSizeMB = (companyMasterData, maxSizeField, area = STORAGE_AREAS.IMAGE) => {
    try {
        const limit = readLimit(companyMasterData, maxSizeField);
        if (limit.unlimited) return UNLIMITED_SIZE_CEILING_MB[area] ?? null;
        const value = Number(limit.value);
        return Number.isFinite(value) && value > 0 ? value : null;
    } catch (err) {
        throw err;
    }
};

// The most files of one kind a vendor may attach to one record:
// CompanyMaster[maxCountField] when it is a whole number >= 0, otherwise
// fallback (a CompanyMaster written before the field existed). Never above
// hardMax - which is also what an open field (OPEN_LIMIT_FIELDS) set to null
// ("no limit") gives.
export const getMaxCount = (companyMasterData, maxCountField, fallback, hardMax) => {
    try {
        const limit = readLimit(companyMasterData, maxCountField);
        if (limit.unlimited) return hardMax;
        const value = limit.value;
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
