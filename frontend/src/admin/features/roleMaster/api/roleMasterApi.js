import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/role-master';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ roles, pagination, usage: { used, limit, remaining }, canWrite }>}
 */
export const getRoles = (params, signal) => apiRequest(`${BASE}/get-roles?${toQuery(params)}`, { signal });

/**
 * The modules this vendor can put in a role, with the operations each offers.
 * @returns {Promise<Array<{ moduleCode, moduleName, availablePermissions: string[] }>>}
 */
export const getAssignableModules = (signal) => apiRequest(`${BASE}/get-assignable-modules`, { signal });

/**
 * Who loses access if the role is deactivated / deleted.
 * @returns {Promise<{ roleName, userCount, users: Array<{ name, username }>, modules: string[] }>}
 */
export const getRoleUsers = (roleId) => apiRequest(`${BASE}/get-role-users/${id(roleId)}`);

/** @param {{ roleName, description, modules: Array<{ moduleCode, permissions }> }} body */
export const createRole = (body) => apiRequest(`${BASE}/create-role`, { method: 'POST', body });

/**
 * @param {{ roleName, description, modules, status: 'A'|'I' }} body
 * @returns {Promise<{ role, affectedUsers }>}
 */
export const updateRole = (roleId, body) => apiRequest(`${BASE}/update-role/${id(roleId)}`, { method: 'PUT', body });

/** @returns {Promise<{ affectedUsers }>} */
export const deleteRole = (roleId) => apiRequest(`${BASE}/delete-role/${id(roleId)}`, { method: 'DELETE' });
