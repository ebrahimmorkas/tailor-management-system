import { useCallback, useEffect, useState } from 'react';
import * as api from './api/customerMeasurementsApi';

/**
 * Loads the Customer Measurements form data once (cloth types, measurements,
 * access, limits). enabled=false skips loading (no access).
 * @returns {{ status: 'idle'|'loading'|'ready'|'error', data, error, reload }}
 */
export const useProfileFormData = (enabled = true) => {
  const [state, setState] = useState({ status: enabled ? 'loading' : 'idle', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    api.getFormData(controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err?.name !== 'AbortError') setState({ status: 'error', data: null, error: err.message || 'Could not load the measurements form.' });
      });
    return () => controller.abort();
  }, [enabled, reloadKey]);
  return { ...state, reload };
};
