import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/orders';

/**
 * Everything the Create Order screen needs.
 * @param {AbortSignal} [signal]
 * @returns {Promise<{
 *   clothTypes: Array<{ _id, name, subTypes: Array<{ _id, name }> }>,
 *   measurements: Array<{ _id, name, code }>,
 *   features: { clothTypes: boolean, subTypes: boolean, measurements: boolean, customers: { search: boolean, create: boolean } },
 *   customerConfig: Object|null,
 *   limits: { measurementValueMaxLength, quantityMin, quantityMax, priceMin, priceMax, priceDecimals }
 * }>}
 */
export const getOrderFormData = (signal) => apiRequest(`${BASE}/get-order-form-data`, { signal });

/**
 * Active customers for the order's customer picker.
 * @param {{ search?: string, searchMode?: 'startsWith'|'contains', limit?: number }} params
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ customers: Array }>}
 */
export const searchCustomers = (params, signal) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return apiRequest(`${BASE}/search-customers?${query.toString()}`, { signal });
};

/** A new customer typed on the order screen - saved straight away. */
export const createCustomer = (customer) =>
  apiRequest(`${BASE}/create-customer`, { method: 'POST', body: customer });
