import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/company-settings';

/** @returns {Promise<{ settings, preview }>} */
export const getBillNumberSettings = (signal) => apiRequest(`${BASE}/get-bill-number-settings`, { signal });

/**
 * @param {{ format, generationMode, minLength, maxLength, prefix, allowSpecialCharacters }} settings
 * @returns {Promise<{ settings, preview }>}
 */
export const updateBillNumberSettings = (settings) =>
  apiRequest(`${BASE}/update-bill-number-settings`, { method: 'PUT', body: settings });

/**
 * The module display names this vendor can set right now (empty = none: hide
 * the section) - what Embroidery / Makkhi records are called on orders.
 * @returns {Promise<{ fields: Array<{ field, moduleCode, label, defaultValue, value }> }>}
 */
export const getModuleDisplayNames = (signal) => apiRequest(`${BASE}/get-module-display-names`, { signal });

/**
 * @param {Object<string, string>} names - e.g. { embroideryDisplayName: 'Kadhai' }
 * @returns {Promise<{ fields }>}
 */
export const updateModuleDisplayNames = (names) =>
  apiRequest(`${BASE}/update-module-display-names`, { method: 'PUT', body: names });
