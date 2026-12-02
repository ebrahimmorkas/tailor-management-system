import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/customers';

/**
 * @param {Object} params - { page, limit, search, searchMode ('startsWith'|'contains'), status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ customers, pagination, usage, config: { displayITSNumberField, billNumber }, canWrite }>}
 */
export const getCustomers = (params, signal) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return apiRequest(`${BASE}/get-customers?${query.toString()}`, { signal });
};

/** @param {Object} customer - the whole form (see CustomerFormModal) */
export const createCustomer = (customer) =>
  apiRequest(`${BASE}/create-customer`, { method: 'POST', body: customer });

export const updateCustomer = (id, customer) =>
  apiRequest(`${BASE}/update-customer/${encodeURIComponent(id)}`, { method: 'PUT', body: customer });

export const activateCustomer = (id) =>
  apiRequest(`${BASE}/activate-customer/${encodeURIComponent(id)}`, { method: 'PATCH' });

export const deactivateCustomer = (id) =>
  apiRequest(`${BASE}/deactivate-customer/${encodeURIComponent(id)}`, { method: 'PATCH' });

export const deleteCustomer = (id) =>
  apiRequest(`${BASE}/delete-customer/${encodeURIComponent(id)}`, { method: 'DELETE' });
