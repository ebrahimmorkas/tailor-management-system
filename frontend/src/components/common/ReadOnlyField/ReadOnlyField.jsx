/**
 * A labelled value that cannot be edited, sized like an InputField so it
 * lines up with inputs in the same row - for calculated values (totals,
 * subtotals, amounts) or anything shown but not typed.
 *
 *   <ReadOnlyField id="kurta-total" label="Total quantity" value={3} hint="Sum of the sub types" />
 *
 * @param {Object} props
 * @param {string} props.id - unique on the page (labels the value)
 * @param {string} props.label
 * @param {React.ReactNode} props.value
 * @param {string} [props.hint] - small text under the value
 * @param {boolean} [props.emphasis] - bolder, tinted value (e.g. a grand total)
 * @param {string} [props.className] - extra classes for the wrapper
 */
const ReadOnlyField = ({ id, label, value, hint = '', emphasis = false, className = '' }) => (
  <div className={`w-full min-w-0 ${className}`}>
    <span id={`${id}-label`} className="mb-1 block text-sm font-medium text-gray-700">{label}</span>
    <output
      id={id}
      aria-labelledby={`${id}-label`}
      aria-live="polite"
      className={`block truncate rounded-lg border px-4 py-2 tabular-nums ${
        emphasis ? 'border-blue-200 bg-blue-50 font-semibold text-blue-900' : 'border-gray-200 bg-gray-50 font-medium text-gray-900'
      }`}
    >
      {value}
    </output>
    {hint && <p className="mt-1 text-xs text-gray-500">{hint}</p>}
  </div>
);

export default ReadOnlyField;
