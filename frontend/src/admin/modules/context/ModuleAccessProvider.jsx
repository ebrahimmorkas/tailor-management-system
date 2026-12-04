import { useCallback, useEffect, useMemo, useState } from 'react';
import { ModuleAccessContext } from './ModuleAccessContext';
import * as moduleMasterApi from '../api/moduleMasterApi';

const INITIAL_STATE = { status: 'idle', modules: [], isOwner: false, hasAccess: false, error: null };

/**
 * Loads, once per sign-in, which modules the signed-in user can open and
 * what they may do in each (owner: everything the vendor has; staff: their
 * roles + extra modules). Every page reads it through useModuleAccess(code)
 * to show only the actions the user may take - the backend enforces the
 * same rules on every request, so this only keeps the UI honest.
 *
 * @param {boolean} props.enabled - fetch only once signed in
 * @param {*} props.userKey - changes when a different user signs in (refetch)
 */
const ModuleAccessProvider = ({ enabled, userKey, children }) => {
  const [state, setState] = useState(INITIAL_STATE);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setState(INITIAL_STATE);
      return undefined;
    }
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: 'loading', error: null }));

    moduleMasterApi
      .getMyAssignedModules(controller.signal)
      .then((data) => {
        setState({
          status: 'ready',
          modules: data?.modules || [],
          isOwner: !!data?.isOwner,
          hasAccess: !!data?.hasAccess,
          error: null,
        });
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setState({ ...INITIAL_STATE, status: 'error', error: err });
      });

    return () => controller.abort();
  }, [enabled, userKey, reloadKey]);

  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  const value = useMemo(() => {
    const byCode = new Map(state.modules.map((module) => [module.code, module]));
    return {
      ...state,
      reload,
      assignedCodes: new Set(byCode.keys()),
      /** The module's entry, or null when the user cannot open it. */
      getModule: (code) => byCode.get(code) || null,
      /** Whether the user may do `permission` in module `code`. */
      can: (code, permission) => !!byCode.get(code)?.permissions.includes(permission),
    };
  }, [state, reload]);

  return <ModuleAccessContext.Provider value={value}>{children}</ModuleAccessContext.Provider>;
};

export default ModuleAccessProvider;
