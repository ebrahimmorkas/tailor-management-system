import { useContext, useMemo } from 'react';
import { ModuleAccessContext } from '../context/ModuleAccessContext';

const NO_ACCESS = { can: () => false, permissions: [], readOnly: true, isAvailable: false };

/** The whole access state (modules, isOwner, hasAccess, status, reload, can). */
export const useModuleAccessState = () => {
  const context = useContext(ModuleAccessContext);
  if (!context) throw new Error('useModuleAccessState must be used inside ModuleAccessProvider.');
  return context;
};

/**
 * What the signed-in user may do in one module:
 *   can('create')  - the permission is theirs (combine with the page's own
 *                    canWrite, which says whether the vendor may write at all)
 *   permissions    - every permission they hold in it
 *   readOnly       - the vendor's own feature switch is off
 *   isAvailable    - they can open the module at all
 *
 * @param {string} code - ModuleMaster code, e.g. 'CUSTOMERS'
 */
export const useModuleAccess = (code) => {
  const context = useModuleAccessState();
  const module = context.getModule(code);
  return useMemo(() => {
    if (!module) return NO_ACCESS;
    const permissions = module.permissions || [];
    return {
      can: (permission) => permissions.includes(permission),
      permissions,
      readOnly: !!module.readOnly,
      isAvailable: true,
    };
  }, [module]);
};

export default useModuleAccess;
