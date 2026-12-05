import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/designation-master';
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
  const body = { name, code, description: description || '' };
  if (precedence !== '' && precedence !== undefined && precedence !== null) body.precedence = Number(precedence);
  return body;
};

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ designations, pagination, usage: { used, limit, remaining }, canWrite }>}
 */
export const getDesignations = (params, signal) => apiRequest(`${BASE}/get-designations?${toQuery(params)}`, { signal });

/**
 * Who holds this designation - for the deactivate / delete confirmation.
 * @returns {Promise<{ designationName, userCount, users: Array<{ name }> }>}
 */
export const getDesignationUsers = (designationId, signal) =>
  apiRequest(`${BASE}/get-designation-users/${id(designationId)}`, { signal });

/** @param {{ name, code, description, precedence }} values */
export const createDesignation = (values) =>
  apiRequest(`${BASE}/create-designation`, { method: 'POST', body: toBody(values) });

export const updateDesignation = (designationId, values) =>
  apiRequest(`${BASE}/update-designation/${id(designationId)}`, { method: 'PUT', body: toBody(values) });

/** One step in the vendor's order. @param {'up'|'down'} direction */
export const moveDesignation = (designationId, direction) =>
  apiRequest(`${BASE}/move-designation/${id(designationId)}`, { method: 'PATCH', body: { direction } });

export const activateDesignation = (designationId) =>
  apiRequest(`${BASE}/activate-designation/${id(designationId)}`, { method: 'PATCH' });

/** @returns {Promise<{ status, changed, affectedUsers }>} */
export const deactivateDesignation = (designationId) =>
  apiRequest(`${BASE}/deactivate-designation/${id(designationId)}`, { method: 'PATCH' });

/** @returns {Promise<{ affectedUsers }>} */
export const deleteDesignation = (designationId) =>
  apiRequest(`${BASE}/delete-designation/${id(designationId)}`, { method: 'DELETE' });
