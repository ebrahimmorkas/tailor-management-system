import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/flow-master';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};

// The form as JSON. Only send precedence when one was typed (missing =
// server decides: create -> last, update -> keep its place).
const toBody = ({ name, code, description, precedence, isDefault, steps }) => {
  const body = {
    name,
    code,
    description: description || '',
    isDefault: !!isDefault,
    steps: steps.map((workId) => ({ workId })),
  };
  if (precedence !== '' && precedence !== undefined && precedence !== null) body.precedence = Number(precedence);
  return body;
};

/**
 * The works a step can be (Work Master), in the vendor's order.
 * @returns {Promise<{ works: Array<{ _id, name, workLocation, status }> }>}
 */
export const getWorkOptions = (signal) => apiRequest(`${BASE}/get-work-options`, { signal });

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ flows, pagination, usage: { used, limit, remaining, maxStepsPerFlow }, canWrite }>}
 */
export const getFlows = (params, signal) => apiRequest(`${BASE}/get-flows?${toQuery(params)}`, { signal });

/** @param {Object} values - { name, code, description, precedence, isDefault, steps: string[] (in order) } */
export const createFlow = (values) =>
  apiRequest(`${BASE}/create-flow`, { method: 'POST', body: toBody(values) });

export const updateFlow = (flowId, values) =>
  apiRequest(`${BASE}/update-flow/${id(flowId)}`, { method: 'PUT', body: toBody(values) });

export const setDefaultFlow = (flowId) =>
  apiRequest(`${BASE}/set-default-flow/${id(flowId)}`, { method: 'PATCH' });

/** One step in the vendor's list of flows. @param {'up'|'down'} direction */
export const moveFlow = (flowId, direction) =>
  apiRequest(`${BASE}/move-flow/${id(flowId)}`, { method: 'PATCH', body: { direction } });

export const activateFlow = (flowId) =>
  apiRequest(`${BASE}/activate-flow/${id(flowId)}`, { method: 'PATCH' });

export const deactivateFlow = (flowId) =>
  apiRequest(`${BASE}/deactivate-flow/${id(flowId)}`, { method: 'PATCH' });

export const deleteFlow = (flowId) =>
  apiRequest(`${BASE}/delete-flow/${id(flowId)}`, { method: 'DELETE' });
