const ArrowUp = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
    <path d="M10 15V5m0 0l-4.5 4.5M10 5l4.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ArrowDown = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
    <path d="M10 5v10m0 0l-4.5-4.5M10 15l4.5-4.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const buttonClass = 'inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 transition-colors hover:bg-gray-50 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * Up / down arrows for a list with a vendor-chosen order (precedence).
 * Pair with the backend's PATCH /move-x/:id { direction }.
 *
 * @param {string} props.itemLabel - what is moved, for screen readers (e.g. "Kurta")
 * @param {boolean} props.isFirst - disables "up"
 * @param {boolean} props.isLast - disables "down"
 * @param {boolean} [props.disabled] - e.g. while a request for this row runs
 * @param {(direction: 'up'|'down') => void} props.onMove
 */
const MoveButtons = ({ itemLabel, isFirst, isLast, disabled = false, onMove }) => (
  <div className="inline-flex gap-1">
    <button
      type="button"
      className={buttonClass}
      disabled={disabled || isFirst}
      onClick={() => onMove('up')}
      aria-label={`Move ${itemLabel} up`}
      title="Move up"
    >
      <ArrowUp />
    </button>
    <button
      type="button"
      className={buttonClass}
      disabled={disabled || isLast}
      onClick={() => onMove('down')}
      aria-label={`Move ${itemLabel} down`}
      title="Move down"
    >
      <ArrowDown />
    </button>
  </div>
);

export default MoveButtons;
