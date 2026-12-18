import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/customer-measurements';
const id = (value) => encodeURIComponent(value);

/**
 * Cloth types (with sub types), measurements, what the vendor may do and the
 * new-customer form settings.
 * @returns {Promise<{ clothTypes: Array<{ _id, name, subTypes: Array<{ _id, name }> }>,
 *   measurements: Array<{ _id, name, code }>, access: { read, write, multiple }, customerConfig, limits }>}
 */
export const getFormData = (signal) => apiRequest(`${BASE}/get-form-data`, { signal });

/** @returns {Promise<{ customer, profiles }>} */
export const getCustomerProfiles = (customerId, signal) => apiRequest(`${BASE}/get-customer-profiles/${id(customerId)}`, { signal });

/** Newest first. @returns {Promise<{ history }>} */
export const getProfileHistory = (profileId, signal) => apiRequest(`${BASE}/get-profile-history/${id(profileId)}`, { signal });

/**
 * @param {Object} values - { customerId, clothTypeId, subTypeIds, name, measurements: [{ measurementId, value }], description }
 */
export const createProfile = (values) => apiRequest(`${BASE}/create-profile`, { method: 'POST', body: values });

/** @param {Object} values - { subTypeIds, name, measurements, description } */
export const updateProfile = (profileId, values) => apiRequest(`${BASE}/update-profile/${id(profileId)}`, { method: 'PUT', body: values });

export const deleteProfile = (profileId) => apiRequest(`${BASE}/delete-profile/${id(profileId)}`, { method: 'DELETE' });

/** @param {{ search?: string, searchMode?: string, limit?: number }} params */
export const searchCustomers = (params, signal) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return apiRequest(`${BASE}/search-customers?${query.toString()}`, { signal });
};

export const createCustomer = (customer) => apiRequest(`${BASE}/create-customer`, { method: 'POST', body: customer });
