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

/**
 * What a new order can be filled from once its customer is picked.
 * excludeOrderId - editing: that order itself is not "the last order".
 * @returns {Promise<{ access: { read, write, multiple }, profiles: Array, lastOrder: Object|null }>}
 */
export const getCustomerPrefetch = (customerId, { excludeOrderId = null } = {}, signal) => {
  const query = excludeOrderId ? `?excludeOrderId=${encodeURIComponent(excludeOrderId)}` : '';
  return apiRequest(`${BASE}/get-customer-prefetch/${encodeURIComponent(customerId)}${query}`, { signal });
};

/** A new customer typed on the order screen - saved straight away. */
export const createCustomer = (customer) =>
  apiRequest(`${BASE}/create-customer`, { method: 'POST', body: customer });

/**
 * One fabric's rolls in stock, for picking what an order is cut from.
 * @returns {Promise<{ fabricId, rolls: Array<{ _id, rollNumber, rollSize, remainingMeters }> }>}
 */
export const getFabricRolls = (fabricId, signal) =>
  apiRequest(`${BASE}/get-fabric-rolls/${encodeURIComponent(fabricId)}`, { signal });

/**
 * Saves a new order (see orderForm.buildOrderPayload). Prices are worked out
 * on the server; the rolls picked are cut from stock.
 * @returns {Promise<{ _id, orderNumber, orderDate, totalQuantity, totalAmount }>}
 */
export const createOrder = (order) => apiRequest(`${BASE}/create-order`, { method: 'POST', body: order });

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};
const idPath = (id) => encodeURIComponent(id);

/**
 * The orders list.
 * @param {Object} params - { page, limit, search, searchMode, status ('all'|'A'|'I'),
 *   sortBy ('newest'|'oldest'|'amountHigh'|'amountLow'), fromDate, toDate (ISO, order date) }
 * @returns {Promise<{ orders: Array<{ _id, orderNumber, orderDate, customer: { name, billNumber, phoneNumber },
 *   totalQuantity, totalAmount, status, hasStockCuts }>, pagination,
 *   usage: { total, month } (each { used, limit, remaining }), stockTracked, canWrite }>}
 */
export const getOrders = (params, signal) => apiRequest(`${BASE}/get-orders?${toQuery(params)}`, { signal });

/** One order as saved, for the read-only view (names and prices of the time). */
export const getOrder = (id, signal) => apiRequest(`${BASE}/get-order/${idPath(id)}`, { signal });

/**
 * The order screen's data for editing one order (its own records included,
 * as saved) + the order: { ...getOrderFormData, order }.
 */
export const getOrderForEdit = (id, signal) => apiRequest(`${BASE}/get-order-for-edit/${idPath(id)}`, { signal });

/** One fabric's rolls as free for the order being edited (what it already cuts included). */
export const getOrderFabricRolls = (orderId, fabricId, signal) =>
  apiRequest(`${BASE}/get-order-fabric-rolls/${idPath(orderId)}/${idPath(fabricId)}`, { signal });

/** Saves an edited order (same body as createOrder, without the order number). */
export const updateOrder = (id, order) => apiRequest(`${BASE}/update-order/${idPath(id)}`, { method: 'PUT', body: order });

export const activateOrder = (id) => apiRequest(`${BASE}/activate-order/${idPath(id)}`, { method: 'PATCH' });

export const deactivateOrder = (id) => apiRequest(`${BASE}/deactivate-order/${idPath(id)}`, { method: 'PATCH' });

/**
 * Deletes an order. returnToStock: the fabric it still has cut goes back on
 * its rolls.
 */
export const deleteOrder = (id, { returnToStock = false } = {}) =>
  apiRequest(`${BASE}/delete-order/${idPath(id)}?${toQuery({ returnToStock: returnToStock ? 'true' : 'false' })}`, { method: 'DELETE' });
