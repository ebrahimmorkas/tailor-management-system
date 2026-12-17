import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/types-of-clothes';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};

// Only send precedence when one was typed (missing = server decides).
const withPrecedence = (body, precedence) => (precedence === '' || precedence === undefined || precedence === null
  ? body
  : { ...body, precedence: Number(precedence) });

// ----- Types --------------------------------------------------------------

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ types, pagination, usage, canWrite, subTypes: { visible, canWrite } }>}
 */
export const getTypes = (params, signal) => apiRequest(`${BASE}/get-types?${toQuery(params)}`, { signal });

/**
 * The vendor's works (active and inactive, in Work Master order), for the
 * type form's "works needed" choice.
 * @returns {Promise<{ works: Array<{ _id, name, status }> }>}
 */
export const getWorkOptions = (signal) => apiRequest(`${BASE}/get-work-options`, { signal });

// Only send skippedWorkIds when the form has them (missing = left as they are).
const withSkippedWorks = (body, skippedWorkIds) => (Array.isArray(skippedWorkIds) ? { ...body, skippedWorkIds } : body);

/**
 * price: number or null (no price). subTypes (optional): [{ name, price }] to
 * create with it, in order. skippedWorkIds (optional): works this cloth
 * never needs.
 */
export const createType = ({ name, price, precedence, subTypes, skippedWorkIds }) =>
  apiRequest(`${BASE}/create-type`, {
    method: 'POST',
    body: withPrecedence(withSkippedWorks({ name, price: price ?? null, ...(subTypes?.length ? { subTypes } : {}) }, skippedWorkIds), precedence),
  });

/**
 * The whole record: price null = no price. subTypes (optional): the type's
 * whole sub type list after editing, in order - [{ id?, name, price }] (no
 * id = new; an existing one left out is deleted). Omit it to leave the sub
 * types as they are.
 */
export const updateType = (typeId, { name, price, precedence, subTypes, skippedWorkIds }) =>
  apiRequest(`${BASE}/update-type/${id(typeId)}`, {
    method: 'PUT',
    body: withPrecedence(withSkippedWorks({ name, price: price ?? null, ...(subTypes ? { subTypes } : {}) }, skippedWorkIds), precedence),
  });

/** @param {'up'|'down'} direction */
export const moveType = (typeId, direction) =>
  apiRequest(`${BASE}/move-type/${id(typeId)}`, { method: 'PATCH', body: { direction } });

export const activateType = (typeId) => apiRequest(`${BASE}/activate-type/${id(typeId)}`, { method: 'PATCH' });
export const deactivateType = (typeId) => apiRequest(`${BASE}/deactivate-type/${id(typeId)}`, { method: 'PATCH' });
/** Also deletes the type's sub types. */
export const deleteType = (typeId) => apiRequest(`${BASE}/delete-type/${id(typeId)}`, { method: 'DELETE' });

// ----- Sub types ----------------------------------------------------------

/**
 * @param {Object} params - { typeId, page, limit, search, status, sortBy, fromDate, toDate }
 * @returns {Promise<{ type, subTypes, pagination, usage, canWrite }>}
 */
export const getSubTypes = (params, signal) => apiRequest(`${BASE}/get-sub-types?${toQuery(params)}`, { signal });

/** price is required for a sub type. */
export const createSubType = ({ typeId, name, price, precedence }) =>
  apiRequest(`${BASE}/create-sub-type`, { method: 'POST', body: withPrecedence({ typeId, name, price }, precedence) });

/** typeId set = move it to that type (placed last there; precedence ignored). */
export const updateSubType = (subTypeId, { typeId, name, price, precedence }) => {
  const body = typeId ? { typeId, name, price } : withPrecedence({ name, price }, precedence);
  return apiRequest(`${BASE}/update-sub-type/${id(subTypeId)}`, { method: 'PUT', body });
};

export const moveSubType = (subTypeId, direction) =>
  apiRequest(`${BASE}/move-sub-type/${id(subTypeId)}`, { method: 'PATCH', body: { direction } });

export const activateSubType = (subTypeId) => apiRequest(`${BASE}/activate-sub-type/${id(subTypeId)}`, { method: 'PATCH' });
export const deactivateSubType = (subTypeId) => apiRequest(`${BASE}/deactivate-sub-type/${id(subTypeId)}`, { method: 'PATCH' });
export const deleteSubType = (subTypeId) => apiRequest(`${BASE}/delete-sub-type/${id(subTypeId)}`, { method: 'DELETE' });
