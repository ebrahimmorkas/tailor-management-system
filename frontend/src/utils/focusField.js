// Takes the user to a form field that needs fixing: waits for it to be shown
// (a section that was just opened may still be animating), scrolls it to the
// middle of the screen, focuses it and puts a glowing red ring around it
// (index.css .field-attention). The ring keeps glowing until
// clearFieldHighlight() is called or another field is highlighted - one at a
// time. Works with any element id - an input, a dropdown, or a whole block
// (e.g. a list of tags).

const HIGHLIGHT_CLASS = 'field-attention';
// How long to wait for a just-opened section to show the field.
const WAIT_LIMIT_MS = 1200;
const FOCUSABLE = 'input:not([type="hidden"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Shown on screen: laid out, and not inside a closed (inert) section.
const isShown = (element) => element.getClientRects().length > 0 && !element.closest('[inert]');

const focusTargetOf = (element) => (element.matches(FOCUSABLE) ? element : element.querySelector(FOCUSABLE));

// The element glowing now (one at a time) and its timer, if it has one.
let highlighted = null;
let highlightTimer = null;

/** Stops the glow on the highlighted field, if any. */
export const clearFieldHighlight = () => {
  if (highlightTimer) window.clearTimeout(highlightTimer);
  highlightTimer = null;
  highlighted?.classList.remove(HIGHLIGHT_CLASS);
  highlighted = null;
};

const highlight = (element, ms) => {
  clearFieldHighlight();
  element.classList.add(HIGHLIGHT_CLASS);
  highlighted = element;
  if (ms > 0) highlightTimer = window.setTimeout(clearFieldHighlight, ms);
};

/**
 * @param {string} id - the element's id
 * @param {Object} [options]
 * @param {number} [options.highlightMs] - how long the ring stays; 0 (default) = until cleared
 * @param {boolean} [options.focus] - also focus it (default true)
 * @returns {Promise<boolean>} whether the field was found and shown
 */
export const focusField = (id, { highlightMs = 0, focus = true } = {}) => new Promise((resolve) => {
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
