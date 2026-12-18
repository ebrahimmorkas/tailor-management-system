import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/audit-trail';

/**
 * A page of the log, newest first.
 * @param {{ page, limit, userId?, entity?, action?, entityId?, search?, fromDate?, toDate? }} params
 * @returns {Promise<{ logs: Array, pagination, retentionDays: number }>}
 */
export const getLogs = (params, signal) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return apiRequest(`${BASE}/get-logs?${query.toString()}`, { signal });
};

/** @returns {Promise<{ users: Array<{ _id, name, role }>, entities: Array<{ value, label }> }>} */
export const getFilterOptions = (signal) => apiRequest(`${BASE}/get-filter-options`, { signal });
