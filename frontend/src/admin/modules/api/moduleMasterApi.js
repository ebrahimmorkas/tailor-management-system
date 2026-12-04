import { apiRequest } from '../../../utils/apiClient';

const BASE = '/modules';

/**
 * The modules the signed-in owner / staff user can open, and what they may
 * do in each - used for the sidebar and to show / hide actions.
 * @returns {Promise<{
 *   modules: Array<{ code, moduleName, precedence, readOnly: boolean, permissions: string[] }>,
 *   isOwner: boolean,
 *   hasAccess: boolean   // false = a staff user with no permission anywhere (No Access page)
 * }>}
 */
export const getMyAssignedModules = (signal) => apiRequest(`${BASE}/get-my-assigned-modules`, { signal });

export default {
  getMyAssignedModules,
};
