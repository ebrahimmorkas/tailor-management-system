import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/fabric-stock';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== false) query.set(key, value);
  });
  return query.toString();
};

/**
 * One row per fabric + the summary cards.
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), lowStock (bool), sortBy }
 * @returns {Promise<{ fabrics, pagination, overview: { fabrics, totalMeters, lowStock }, lowStockThreshold,
 *   rollSizes: number[], reasons: { increase: [{ value, label }], decrease: [{ value, label }] } }>}
 */
export const getStock = (params, signal) => apiRequest(`${BASE}/get-stock?${toQuery(params)}`, { signal });

/**
 * One fabric's rolls (in stock; plus recent used-up ones with includeFinished).
 * @returns {Promise<{ fabric, rolls: [{ _id, rollNumber, rollSize, remainingMeters, state, isOffered }] }>}
 */
export const getRolls = (fabricId, { includeFinished = false } = {}, signal) =>
  apiRequest(`${BASE}/get-rolls/${id(fabricId)}?${toQuery({ includeFinished })}`, { signal });

/** @param {{ rollSize, rolls, reason, note, entryDate }} body */
export const increaseStock = (fabricId, body) =>
  apiRequest(`${BASE}/increase-stock/${id(fabricId)}`, { method: 'POST', body });

/** @param {{ lines: [{ rollId, meters }], reason, note, entryDate }} body */
export const decreaseStock = (fabricId, body) =>
  apiRequest(`${BASE}/decrease-stock/${id(fabricId)}`, { method: 'POST', body });

/** @param {{ lines: [{ rollId, remainingMeters }], note, entryDate }} body */
export const adjustStock = (fabricId, body) =>
  apiRequest(`${BASE}/adjust-stock/${id(fabricId)}`, { method: 'POST', body });

/**
 * @param {Object} params - { page, limit, fabricId, type, userId, fromDate, toDate (ISO) }
 * @returns {Promise<{ entries, pagination }>}
 */
export const getStockHistory = (params, signal) => apiRequest(`${BASE}/get-stock-history?${toQuery(params)}`, { signal });

/** @returns {Promise<{ users: [{ _id, name }] }>} */
export const getStockHistoryUsers = (signal) => apiRequest(`${BASE}/get-stock-history-users`, { signal });
