import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/orders';

/**
 * Everything the Create Order screen needs.
 * @param {AbortSignal} [signal]
 * @returns {Promise<{
 *   clothTypes: Array<{ _id, name, price: number|null, subTypes: Array<{ _id, name, price: number|null }> }>,
 *   measurements: Array<{ _id, name, code }>,
 *   embroideries / makkhis: Array<{ _id, name, code, description, price: number|null, images: Array<{ _id, url }> }>,
 *   features: { clothTypes, subTypes, measurements, embroidery, makkhi: boolean, customers: { search: boolean, create: boolean } },
 *   customerConfig: Object|null,
 *   limits: { measurementValueMaxLength, measurementSetsMax, descriptionMaxLength, designTagsMax,
 *     quantityMin, quantityMax, amountMin, amountMax, amountDecimals }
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
