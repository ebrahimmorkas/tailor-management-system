import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/auth';

/**
 * @param {string} identifier - email or phone number
 * @param {string} password
 * @returns {Promise<{ user: Object, accessToken: string }>}
 */
export const login = (identifier, password) =>
  apiRequest(`${BASE}/login`, { method: 'POST', body: { identifier, password }, auth: false });

/**
 * Exchanges the httpOnly refresh-token cookie for a new access token.
 * @returns {Promise<{ accessToken: string, user: Object }>}
 */
export const refreshToken = () => apiRequest(`${BASE}/refresh-token`, { method: 'POST', auth: false });

export const logout = () => apiRequest(`${BASE}/logout`, { method: 'POST', auth: false });

export const logoutAll = () => apiRequest(`${BASE}/logout-all`, { method: 'POST', auth: false });

export default {
  login,
  refreshToken,
  logout,
  logoutAll,
};
