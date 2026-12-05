import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/users';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), roleId, designationId, sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ users, pagination, usage, canWrite, canCreate, canEdit, canDelete, canChangeStatus }>}
 */
export const getUsers = (params, signal) => apiRequest(`${BASE}/get-users?${toQuery(params)}`, { signal });

/**
 * Roles (with what each gives), modules, designations, what the signed-in
 * user may give, limits and today's date - for the user form and the filters.
 * designationsEnabled false = Designation Master is not available: hide
 * designations everywhere (designations is then empty).
 * @returns {Promise<{ roles, modules, designationsEnabled: boolean,
 *   designations: Array<{ designationId, name, code, status }>,
 *   grantable: Object|null, usage, today: string, canChangePassword: boolean }>}
 */
export const getUserFormOptions = (signal) => apiRequest(`${BASE}/get-user-form-options`, { signal });

/** @param {{ name, email, phone_no, password, roles, extraModules, revokedPermissions, designationIds? }} body */
export const createUser = (body) => apiRequest(`${BASE}/create-user`, { method: 'POST', body });

/**
 * @param {{ name, email, phone_no, password?, roles, extraModules, revokedPermissions, designationIds? }} body
 *   designationIds missing = keep the user's designations
 */
export const updateUser = (userId, body) => apiRequest(`${BASE}/update-user/${id(userId)}`, { method: 'PUT', body });

export const activateUser = (userId) => apiRequest(`${BASE}/activate-user/${id(userId)}`, { method: 'PATCH' });
export const deactivateUser = (userId) => apiRequest(`${BASE}/deactivate-user/${id(userId)}`, { method: 'PATCH' });
export const deleteUser = (userId) => apiRequest(`${BASE}/delete-user/${id(userId)}`, { method: 'DELETE' });

export const bulkActivateUsers = (ids) => apiRequest(`${BASE}/bulk-activate-users`, { method: 'PATCH', body: { ids } });
export const bulkDeactivateUsers = (ids) => apiRequest(`${BASE}/bulk-deactivate-users`, { method: 'PATCH', body: { ids } });
export const bulkDeleteUsers = (ids) => apiRequest(`${BASE}/bulk-delete-users`, { method: 'POST', body: { ids } });
