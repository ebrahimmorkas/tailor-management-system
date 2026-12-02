import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/measurement-master';

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ measurements, pagination, usage: { used, limit, remaining }, canWrite }>}
 */
export const getMeasurements = (params, signal) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return apiRequest(`${BASE}/get-measurements?${query.toString()}`, { signal });
};

export const createMeasurement = (name) =>
  apiRequest(`${BASE}/create-measurement`, { method: 'POST', body: { name } });

export const updateMeasurement = (id, name) =>
  apiRequest(`${BASE}/update-measurement/${encodeURIComponent(id)}`, { method: 'PUT', body: { name } });

export const activateMeasurement = (id) =>
  apiRequest(`${BASE}/activate-measurement/${encodeURIComponent(id)}`, { method: 'PATCH' });

export const deactivateMeasurement = (id) =>
  apiRequest(`${BASE}/deactivate-measurement/${encodeURIComponent(id)}`, { method: 'PATCH' });

export const deleteMeasurement = (id) =>
  apiRequest(`${BASE}/delete-measurement/${encodeURIComponent(id)}`, { method: 'DELETE' });
