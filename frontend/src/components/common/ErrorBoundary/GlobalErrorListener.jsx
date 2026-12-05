import { useEffect } from 'react';
import { useToast } from '../Toast';

const describe = (reason) => {
  if (!reason) return 'An unexpected error occurred.';
  if (typeof reason === 'string') return reason;
  return reason.message || String(reason);
};

/**
 * Shows an error toast for any error that no code handled - a rejected
 * promise nobody awaited, or a script error outside React rendering - so a
 * failure is never silent. Render it once, inside the ToastProvider.
 * A cancelled request (AbortError) is not a failure and is ignored.
 */
const GlobalErrorListener = () => {
  const toast = useToast();

  useEffect(() => {
    const onRejection = (event) => {
      const reason = event.reason;
      if (reason?.name === 'AbortError') return;
      console.error('[Unhandled promise rejection]', reason);
      toast.error(describe(reason), { title: 'Something went wrong', duration: 8000 });
    };
    const onError = (event) => {
      // Resource load errors (a broken <img>) have no error object - not a crash.
      if (!event.error) return;
      console.error('[Uncaught error]', event.error);
      toast.error(describe(event.error), { title: 'Something went wrong', duration: 8000 });
    };
    window.addEventListener('unhandledrejection', onRejection);
    window.addEventListener('error', onError);
    return () => {
      window.removeEventListener('unhandledrejection', onRejection);
      window.removeEventListener('error', onError);
    };
    // toast is rebuilt each render but always calls the same provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
};

export default GlobalErrorListener;
