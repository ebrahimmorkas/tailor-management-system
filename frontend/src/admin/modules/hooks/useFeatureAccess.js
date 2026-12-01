import { useEffect, useState } from 'react';
import { apiRequest } from '../../../utils/apiClient';

/**
 * Fetches the vendor's effective feature switches (CompanyMaster AND
 * WebsiteMaster, computed by the backend as `featureAccess`). `featureAccess`
 * is null until loaded (or if the fetch fails) - callers treat null as
 * "unknown, show everything" so a slow request never blanks the UI.
 *
 * @param {boolean} enabled - Only fetches once true (e.g. once authenticated).
 */
export const useFeatureAccess = (enabled) => {
  const [featureAccess, setFeatureAccess] = useState(null);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    apiRequest('/company-master/get-company-master-data')
      .then((data) => {
        if (cancelled) return;
        // A feature gated by a plan number rather than a flag can be added
        // here as its own derived key, e.g. { ...access, xEnabled: data.numberOfXAllowed > 0 }.
        setFeatureAccess(data?.featureAccess || null);
      })
      .catch(() => {
        if (!cancelled) setFeatureAccess(null);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return featureAccess;
};

export default useFeatureAccess;
