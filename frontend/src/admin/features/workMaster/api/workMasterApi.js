import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/work-master';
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
const toBody = ({ name, description, workLocation, precedence }) => {
  const body = { name, description: description || '', workLocation };
  if (precedence !== '' && precedence !== undefined && precedence !== null) body.precedence = Number(precedence);
  return body;
};

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'),
 *   workLocation ('all'|'IN_HOUSE'|'OUT_HOUSE'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ works, pagination, usage: { used, limit, remaining }, canWrite }>}
 */
export const getWorks = (params, signal) => apiRequest(`${BASE}/get-works?${toQuery(params)}`, { signal });

/**
 * Who has this work - for the deactivate / delete confirmation.
 * @returns {Promise<{ workName, userCount, users: Array<{ name }>, flowCount, flows: Array<{ name }>, openWorkCount }>}
 */
export const getWorkUsers = (workId, signal) =>
  apiRequest(`${BASE}/get-work-users/${id(workId)}`, { signal });

/** @param {{ name, description, workLocation, precedence }} values */
export const createWork = (values) =>
  apiRequest(`${BASE}/create-work`, { method: 'POST', body: toBody(values) });

export const updateWork = (workId, values) =>
  apiRequest(`${BASE}/update-work/${id(workId)}`, { method: 'PUT', body: toBody(values) });

/** One step in the vendor's order. @param {'up'|'down'} direction */
export const moveWork = (workId, direction) =>
  apiRequest(`${BASE}/move-work/${id(workId)}`, { method: 'PATCH', body: { direction } });

export const activateWork = (workId) =>
  apiRequest(`${BASE}/activate-work/${id(workId)}`, { method: 'PATCH' });

/** @returns {Promise<{ status, changed, affectedUsers }>} */
export const deactivateWork = (workId) =>
  apiRequest(`${BASE}/deactivate-work/${id(workId)}`, { method: 'PATCH' });

/** @returns {Promise<{ affectedUsers }>} */
export const deleteWork = (workId) =>
  apiRequest(`${BASE}/delete-work/${id(workId)}`, { method: 'DELETE' });
