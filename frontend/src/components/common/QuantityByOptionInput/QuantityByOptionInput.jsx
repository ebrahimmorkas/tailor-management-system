import Dropdown from '../DropDown/Dropdown';
import Button from '../Buttons/Button';

let keySeed = 0;
/**
 * A new row: { key, option, quantity }. option is the chosen option's value
 * as a string ('' = not chosen yet); quantity is the typed text.
 */
export const createQuantityRow = (option = '', quantity = '') => {
  keySeed += 1;
  return { key: `qty-${Date.now().toString(36)}-${keySeed}`, option: option === null || option === undefined ? '' : String(option), quantity };
};

const RemoveIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
  </svg>
);

const digitsOnly = (text, maxLength) => String(text ?? '').replace(/\D/g, '').slice(0, maxLength);

/**
 * Rows of "<quantity> of <option>", each option used at most once - e.g.
 * fabric stock "10 rolls of 30 m", stock per size "4 pieces of XL", packs
 * "3 boxes of 12". The option comes from a fixed list (a dropdown); the
 * quantity is a whole number typed by the user. A row whose option is no
 * longer in the list (retired) keeps it, shown with retiredOptionLabel, but
 * no other row can pick it. Controlled: the parent keeps `rows`.
 *
 * @param {string} props.id - id prefix for the inputs
 * @param {string} [props.label]
 * @param {string} [props.helperText]
 * @param {Array<{ value: string, label: string }>} props.options - the options that can be picked now
 * @param {Array<{ key, option: string, quantity: string }>} props.rows - see createQuantityRow
 * @param {(rows) => void} props.onChange
 * @param {string} [props.optionLabel='Option'] - e.g. 'Roll size'
 * @param {string} [props.quantityLabel='Quantity'] - e.g. 'Number of rolls'
 * @param {string} [props.optionPlaceholder] - dropdown placeholder
 * @param {string} [props.quantityPlaceholder] - e.g. '0'
 * @param {(value: string) => string} [props.retiredOptionLabel] - label of a row's option
 *   that is not in `options` (default: the value + " (no longer available)")
 * @param {number} [props.quantityMaxLength=7] - most digits in a quantity
 * @param {(row) => React.ReactNode} [props.renderRowSummary] - shown at the end of a row
 *   (e.g. "= 300 m")
 * @param {string} [props.addLabel='Add row']
 * @param {string} [props.emptyText] - shown when there are no rows
 * @param {Object<number, { option?: string, quantity?: string }>} [props.rowErrors] - per row index
 * @param {string} [props.error] - error for the list as a whole
 * @param {boolean} [props.disabled]
 */
const QuantityByOptionInput = ({
  id,
  label = '',
  helperText = '',
  options = [],
  rows = [],
  onChange,
  optionLabel = 'Option',
  quantityLabel = 'Quantity',
  optionPlaceholder = 'Select',
  quantityPlaceholder = '0',
  retiredOptionLabel = (value) => `${value} (no longer available)`,
  quantityMaxLength = 7,
  renderRowSummary = null,
  addLabel = 'Add row',
  emptyText = 'No rows yet.',
  rowErrors = {},
  error = '',
  disabled = false,
}) => {
  const offered = new Set(options.map((option) => option.value));
  const used = new Set(rows.map((row) => row.option).filter(Boolean));
  // Every offered option is already on a row: nothing left to add.
  const allUsed = options.length > 0 && options.every((option) => used.has(option.value));

  const updateAt = (index, changes) => {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...changes } : row)));
  };

  const removeAt = (index) => {
    if (disabled) return;
    onChange(rows.filter((_, i) => i !== index));
  };

  const addRow = () => {
    if (disabled || allUsed) return;
    // Pre-pick the first option nobody uses yet.
    const next = options.find((option) => !used.has(option.value));
    onChange([...rows, createQuantityRow(next ? next.value : '', '')]);
  };

  return (
    <div className="space-y-2">
      {(label || helperText) && (
        <div className="min-w-0">
          {label && <p className="text-sm font-medium text-gray-700">{label}</p>}
          {helperText && <p className="text-xs text-gray-500">{helperText}</p>}
        </div>
      )}

      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-sm text-gray-500">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row, index) => {
            const retired = row.option !== '' && !offered.has(row.option);
            // This row's own option + every option no other row uses.
            const rowOptions = [
              ...(retired ? [{ value: row.option, label: retiredOptionLabel(row.option) }] : []),
              ...options.filter((option) => option.value === row.option || !used.has(option.value)),
            ];
            const errors = rowErrors[index] || {};
            return (
              <li
                key={row.key}
                className={`rounded-lg border p-3 ${retired ? 'border-amber-200 bg-amber-50/60' : 'border-gray-200 bg-gray-50/60'}`}
              >
                <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2 sm:gap-3">
                  <Dropdown
                    id={`${id}-option-${index}`}
                    label={optionLabel}
                    size="sm"
                    options={rowOptions}
                    value={row.option}
                    placeholder={optionPlaceholder}
                    disabled={disabled || retired}
                    error={errors.option}
                    onChange={(value) => updateAt(index, { option: value ? String(value) : '' })}
                  />
                  <div className="min-w-0">
                    <label htmlFor={`${id}-qty-${index}`} className="mb-1 block text-sm font-medium text-gray-700">{quantityLabel}</label>
                    <input
                      id={`${id}-qty-${index}`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      value={row.quantity}
                      placeholder={quantityPlaceholder}
                      disabled={disabled}
                      aria-invalid={!!errors.quantity}
                      onChange={(e) => updateAt(index, { quantity: digitsOnly(e.target.value, quantityMaxLength) })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.preventDefault();
                      }}
                      className={`w-full rounded-lg border bg-white px-3 py-1.5 text-sm tabular-nums focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-gray-50 ${
                        errors.quantity ? 'border-red-400 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                      }`}
                    />
                    {errors.quantity && <p className="mt-1 text-xs text-red-600">{errors.quantity}</p>}
                  </div>
                  <div className="pt-6">
                    <button
                      type="button"
                      onClick={() => removeAt(index)}
                      disabled={disabled}
                      className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:cursor-not-allowed disabled:opacity-50"
                      aria-label={`Remove row ${index + 1}`}
                      title="Remove"
                    >
                      <RemoveIcon />
                    </button>
                  </div>
                </div>
                {(renderRowSummary || retired) && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
                    {retired ? (
                      <span className="font-medium text-amber-800">No longer offered - kept on this record, but it can't be picked again once removed.</span>
                    ) : <span />}
                    {renderRowSummary && <span className="text-gray-600 tabular-nums">{renderRowSummary(row)}</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}

      {!disabled && options.length > 0 && (
        <Button variant="ghost" size="sm" onClick={addRow} disabled={allUsed} title={allUsed ? `Every ${optionLabel.toLowerCase()} already has a row` : undefined}>
          + {addLabel}
        </Button>
      )}
    </div>
  );
};

export default QuantityByOptionInput;
