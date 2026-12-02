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

// Only send precedence when one was typed (missing = server decides:
// create -> last, update -> keep its place).
const withPrecedence = (body, precedence) => (precedence === '' || precedence === undefined || precedence === null
  ? body
  : { ...body, precedence: Number(precedence) });

export const createMeasurement = ({ name, precedence }) =>
  apiRequest(`${BASE}/create-measurement`, { method: 'POST', body: withPrecedence({ name }, precedence) });

export const updateMeasurement = (id, { name, precedence }) =>
  apiRequest(`${BASE}/update-measurement/${encodeURIComponent(id)}`, { method: 'PUT', body: withPrecedence({ name }, precedence) });

/** One step in the vendor's order. @param {'up'|'down'} direction */
export const moveMeasurement = (id, direction) =>
  apiRequest(`${BASE}/move-measurement/${encodeURIComponent(id)}`, { method: 'PATCH', body: { direction } });

export const activateMeasurement = (id) =>
  apiRequest(`${BASE}/activate-measurement/${encodeURIComponent(id)}`, { method: 'PATCH' });

export const deactivateMeasurement = (id) =>
  apiRequest(`${BASE}/deactivate-measurement/${encodeURIComponent(id)}`, { method: 'PATCH' });

export const deleteMeasurement = (id) =>
  apiRequest(`${BASE}/delete-measurement/${encodeURIComponent(id)}`, { method: 'DELETE' });
