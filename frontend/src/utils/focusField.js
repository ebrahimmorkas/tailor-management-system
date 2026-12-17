// Takes the user to a form field that needs fixing: waits for it to be shown
// (a section that was just opened may still be animating), scrolls it to the
// middle of the screen, focuses it and flashes a ring around it. Works with
// any element id - an input, a dropdown, or a whole block (e.g. a list of
// tags).

const HIGHLIGHT_CLASSES = ['ring-4', 'ring-red-300', 'ring-offset-2', 'rounded-lg', 'transition-shadow'];
const DEFAULT_HIGHLIGHT_MS = 2500;
// How long to wait for a just-opened section to show the field.
const WAIT_LIMIT_MS = 1200;
const FOCUSABLE = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Shown on screen: laid out, and not inside a closed (inert) section.
const isShown = (element) => element.getClientRects().length > 0 && !element.closest('[inert]');

const focusTargetOf = (element) => (element.matches(FOCUSABLE) ? element : element.querySelector(FOCUSABLE));

const highlight = (element, ms) => {
  element.classList.add(...HIGHLIGHT_CLASSES);
  window.setTimeout(() => element.classList.remove(...HIGHLIGHT_CLASSES), ms);
};

/**
 * @param {string} id - the element's id
 * @param {Object} [options]
 * @param {number} [options.highlightMs] - how long the ring stays
 * @param {boolean} [options.focus] - also focus it (default true)
 * @returns {Promise<boolean>} whether the field was found and shown
 */
export const focusField = (id, { highlightMs = DEFAULT_HIGHLIGHT_MS, focus = true } = {}) => new Promise((resolve) => {
  if (!id || typeof document === 'undefined') {
    resolve(false);
    return;
  }
  const started = performance.now();
  const attempt = () => {
    const element = document.getElementById(id);
    if (!element || !isShown(element)) {
      if (performance.now() - started < WAIT_LIMIT_MS) {
        window.requestAnimationFrame(attempt);
      } else {
        resolve(false);
      }
      return;
    }
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    if (focus) focusTargetOf(element)?.focus({ preventScroll: true });
    highlight(element, highlightMs);
    resolve(true);
  };
  window.requestAnimationFrame(attempt);
});

export default focusField;
