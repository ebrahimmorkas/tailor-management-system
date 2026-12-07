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

/**
 * The fabric roll sizes (meters per roll) Fabric Master stock picks from.
 * available false = Fabric Master is not on for this vendor: hide the section.
 * canEdit false = Fabric Master is read-only for the vendor.
 * @returns {Promise<{ available: boolean, canEdit: boolean, rollSizes: number[] }>}
 */
export const getFabricRollSizes = (signal) => apiRequest(`${BASE}/get-fabric-roll-sizes`, { signal });

/**
 * The WHOLE list every time (a size left out is removed; [] = none).
 * @param {number[]} rollSizes
 * @returns {Promise<{ available, canEdit, rollSizes }>}
 */
export const updateFabricRollSizes = (rollSizes) =>
  apiRequest(`${BASE}/update-fabric-roll-sizes`, { method: 'PUT', body: { rollSizes } });

/** Order number settings: { settings, preview }. */
export const getOrderNumberSettings = (signal) => apiRequest(`${BASE}/get-order-number-settings`, { signal });

/** Saves the order number settings (every field): { settings, preview }. */
export const updateOrderNumberSettings = (settings) =>
  apiRequest(`${BASE}/update-order-number-settings`, { method: 'PUT', body: settings });
