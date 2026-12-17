import Checkbox from '../Checkbox/Checkbox';

const COLUMN_CLASSES = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 min-[360px]:grid-cols-2',
  3: 'grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3',
};

/**
 * A labelled group of checkboxes that picks any number of options, with an
 * "All" toggle. Each option is a large tap target, so it works on the
 * smallest phones; the columns collapse to one on very narrow screens.
 *
 * @param {Object} props
 * @param {string} props.id - base id (each box gets `${id}-${value}`)
 * @param {string} [props.label]
 * @param {string} [props.helperText] - shown under the label
 * @param {Array<{ value: string, label: string, description?: string, disabled?: boolean }>} props.options
 * @param {string[]} props.value - the ticked option values
 * @param {(next: string[]) => void} props.onChange - the ticked values, in option order
 * @param {1|2|3} [props.columns] - columns on wide screens (default 2)
 * @param {boolean} [props.showSelectAll] - show the "All" toggle (default true, when there are 2+ options)
 * @param {boolean} [props.disabled]
 * @param {string} [props.emptyText] - shown when there are no options
 * @param {string} [props.error]
 * @param {string} [props.summary] - short text next to the label (e.g. "3 of 4 ticked")
 */
const CheckboxGroup = ({
  id,
  label = '',
  helperText = '',
  options,
  value,
  onChange,
  columns = 2,
  showSelectAll = true,
  disabled = false,
  emptyText = 'Nothing to choose from yet.',
  error = '',
  summary = '',
}) => {
  const ticked = new Set(value);
  const enabled = options.filter((option) => !option.disabled);
  const allTicked = enabled.length > 0 && enabled.every((option) => ticked.has(option.value));
  const someTicked = enabled.some((option) => ticked.has(option.value));

  // Keeps the option order, so the result never depends on the click order.
  const emit = (nextSet) => onChange(options.filter((option) => nextSet.has(option.value)).map((option) => option.value));

  const toggle = (optionValue, checked) => {
    const next = new Set(ticked);
    if (checked) next.add(optionValue);
    else next.delete(optionValue);
    emit(next);
  };

  const toggleAll = (checked) => {
    const next = new Set(ticked);
    enabled.forEach((option) => (checked ? next.add(option.value) : next.delete(option.value)));
    emit(next);
  };

  return (
    <fieldset className="min-w-0" aria-describedby={error ? `${id}-error` : undefined}>
      {(label || summary) && (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          {label && <legend className="text-sm font-medium text-gray-700">{label}</legend>}
          {summary && <span className="text-xs text-gray-500">{summary}</span>}
        </div>
      )}
      {helperText && <p className="mt-0.5 text-xs text-gray-500">{helperText}</p>}

      {options.length === 0 ? (
        <p className="mt-2 rounded-lg border border-dashed border-gray-300 px-3 py-3 text-sm text-gray-500">{emptyText}</p>
      ) : (
        <div className={`mt-2 rounded-lg border ${error ? 'border-red-300' : 'border-gray-200'}`}>
          {showSelectAll && options.length > 1 && (
            <div className="border-b border-gray-100 bg-gray-50 px-3 py-2">
              <Checkbox
                id={`${id}-all`}
                label="All"
                checked={allTicked}
                indeterminate={someTicked && !allTicked}
                disabled={disabled || enabled.length === 0}
                onChange={(event) => toggleAll(event.target.checked)}
              />
            </div>
          )}
          <div className={`grid gap-x-3 p-1 ${COLUMN_CLASSES[columns] || COLUMN_CLASSES[2]}`}>
            {options.map((option) => (
              <div key={option.value} className="min-w-0 rounded-md px-2 py-2 hover:bg-gray-50">
                <Checkbox
                  id={`${id}-${option.value}`}
                  label={option.label}
                  description={option.description}
                  checked={ticked.has(option.value)}
                  disabled={disabled || option.disabled}
                  labelClassName="break-words"
                  onChange={(event) => toggle(option.value, event.target.checked)}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-600" role="alert">{error}</p>}
    </fieldset>
  );
};

export default CheckboxGroup;
