import { useCallback, useContext } from 'react';
import { ToastContext } from './ToastContext';

// Turns a form's errors into readable lines: a string, or an object of
// field -> message (nested objects / arrays such as per-row errors are walked).
const collectMessages = (errors, out = []) => {
  if (!errors) return out;
  if (typeof errors === 'string') {
    if (errors.trim()) out.push(errors.trim());
    return out;
  }
  if (Array.isArray(errors)) {
    errors.forEach((entry) => collectMessages(entry?.message ?? entry, out));
    return out;
  }
  if (typeof errors === 'object') Object.values(errors).forEach((value) => collectMessages(value, out));
  return out;
};

/**
 * For forms: shows a form's validation errors as an error toast as well, so a
 * failure is noticed even when the field is scrolled out of view. Call it
 * wherever the form sets its errors after a submit (the form still shows each
 * error at its field).
 *
 *   const toastErrors = useErrorToast();
 *   setErrors(found);
 *   toastErrors(found);                       // nothing happens when empty
 *   toastErrors(fieldErrors, result.message); // a server refusal
 *
 * Works without a ToastProvider (does nothing then).
 *
 * @returns {(errors: string|Object|Array, fallbackMessage?: string) => void}
 */
export const useErrorToast = () => {
  const ctx = useContext(ToastContext);
  return useCallback((errors, fallbackMessage = '') => {
    if (!ctx) return;
    const messages = [...new Set(collectMessages(errors))];
    if (!messages.length && fallbackMessage) messages.push(fallbackMessage);
    if (!messages.length) return;
    const extra = messages.length > 1 ? ` (+${messages.length - 1} more - see the form)` : '';
    ctx.addToast({
      variant: 'error',
      title: messages.length > 1 ? 'Please fix the highlighted fields' : 'Could not save',
      message: `${messages[0]}${extra}`,
      duration: 6000,
    });
  }, [ctx]);
};

export default useErrorToast;
