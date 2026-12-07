/**
 * A small set of buttons for picking one of a few options (e.g. "Shop
 * fabric | Customer's fabric"). Keyboard: each option is a radio; arrow keys
 * move between them.
 *
 * @param {Array<{ value: string, label: string }>} props.options
 * @param {string} props.value
 * @param {(value: string) => void} props.onChange
 * @param {string} props.ariaLabel - what is being chosen
 * @param {boolean} [props.disabled]
 * @param {'sm'|'md'} [props.size='sm']
 * @param {boolean} [props.fullWidth] - stretch to the container (each option equal)
 */
const SIZES = { sm: 'px-3 py-1 text-xs', md: 'px-4 py-1.5 text-sm' };

const SegmentedControl = ({ options, value, onChange, ariaLabel, disabled = false, size = 'sm', fullWidth = false }) => {
  const move = (step) => {
    const index = options.findIndex((option) => option.value === value);
    const next = options[(index + step + options.length) % options.length];
    if (next) onChange(next.value);
  };
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`${fullWidth ? 'flex w-full' : 'inline-flex'} rounded-lg bg-gray-100 p-0.5`}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(1); }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            onClick={() => !selected && onChange(option.value)}
            className={`${fullWidth ? 'flex-1' : ''} ${SIZES[size] || SIZES.sm} rounded-md font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60 ${
              selected ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
};

export default SegmentedControl;
