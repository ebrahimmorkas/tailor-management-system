import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/embroidery-master';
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
 * @returns {Promise<{ embroideries, pagination, usage: { used, limit, remaining }, canWrite }>}
 */
export const getEmbroideries = (params, signal) => apiRequest(`${BASE}/get-embroideries?${toQuery(params)}`, { signal });

export const createEmbroidery = (values) =>
  apiRequest(`${BASE}/create-embroidery`, { method: 'POST', body: toBody(values) });

export const updateEmbroidery = (embroideryId, values) =>
  apiRequest(`${BASE}/update-embroidery/${id(embroideryId)}`, { method: 'PUT', body: toBody(values) });

/** One step in the vendor's order. @param {'up'|'down'} direction */
export const moveEmbroidery = (embroideryId, direction) =>
  apiRequest(`${BASE}/move-embroidery/${id(embroideryId)}`, { method: 'PATCH', body: { direction } });

export const activateEmbroidery = (embroideryId) =>
  apiRequest(`${BASE}/activate-embroidery/${id(embroideryId)}`, { method: 'PATCH' });

export const deactivateEmbroidery = (embroideryId) =>
  apiRequest(`${BASE}/deactivate-embroidery/${id(embroideryId)}`, { method: 'PATCH' });

export const deleteEmbroidery = (embroideryId) =>
  apiRequest(`${BASE}/delete-embroidery/${id(embroideryId)}`, { method: 'DELETE' });
