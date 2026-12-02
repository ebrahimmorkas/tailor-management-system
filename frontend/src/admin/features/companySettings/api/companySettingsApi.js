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
