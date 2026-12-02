import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/makkhi-master';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};

// Only send precedence when one was typed (missing = server decides:
// create -> last, update -> keep its place).
const toBody = ({ name, code, description, precedence }) => {
  const body = { name, code, description };
  if (precedence !== '' && precedence !== undefined && precedence !== null) body.precedence = Number(precedence);
  return body;
};

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ makkhis, pagination, usage: { used, limit, remaining }, canWrite }>}
 */
export const getMakkhis = (params, signal) => apiRequest(`${BASE}/get-makkhis?${toQuery(params)}`, { signal });

export const createMakkhi = (values) =>
  apiRequest(`${BASE}/create-makkhi`, { method: 'POST', body: toBody(values) });

export const updateMakkhi = (makkhiId, values) =>
  apiRequest(`${BASE}/update-makkhi/${id(makkhiId)}`, { method: 'PUT', body: toBody(values) });

/** One step in the vendor's order. @param {'up'|'down'} direction */
export const moveMakkhi = (makkhiId, direction) =>
  apiRequest(`${BASE}/move-makkhi/${id(makkhiId)}`, { method: 'PATCH', body: { direction } });

export const activateMakkhi = (makkhiId) =>
  apiRequest(`${BASE}/activate-makkhi/${id(makkhiId)}`, { method: 'PATCH' });

export const deactivateMakkhi = (makkhiId) =>
  apiRequest(`${BASE}/deactivate-makkhi/${id(makkhiId)}`, { method: 'PATCH' });

export const deleteMakkhi = (makkhiId) =>
  apiRequest(`${BASE}/delete-makkhi/${id(makkhiId)}`, { method: 'DELETE' });
