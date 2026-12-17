import Checkbox from '../Checkbox/Checkbox';
import { allocatedTotal } from './allocation';

const digitsOnly = (text, maxLength) => String(text ?? '').replace(/\D/g, '').slice(0, maxLength);

/**
 * Pick some of each row, up to that row's own maximum - e.g. how many pieces
 * of each measurement to give a worker, how many of each item to deliver,
 * how many units to move from each bin. A row is picked by its checkbox
 * (quantity starts at its max) or by typing a quantity; rows with max 0
 * show why they cannot be picked (disabledReason). Controlled: the parent
 * keeps `value` ({ [key]: quantityText }) - a key missing = not picked.
 *
 * @param {string} props.id - id prefix for the inputs
 * @param {Array<{ key: string, label: React.ReactNode, sublabel?: React.ReactNode,
 *   max: number, disabledReason?: string, group?: string }>} props.items - rows in order;
 *   consecutive rows with the same `group` are listed under that heading
 * @param {Object<string, string>} props.value
 * @param {(value: Object<string, string>) => void} props.onChange
 * @param {string} [props.label]
 * @param {string} [props.helperText]
 * @param {string} [props.quantityLabel='Quantity'] - accessible name of every box
 * @param {string} [props.unit='pcs'] - shown after "of N"
 * @param {Object<string, string>} [props.errors] - per row key
 * @param {string} [props.error] - for the list as a whole
 * @param {boolean} [props.disabled]
 * @param {string} [props.emptyText]
 * @param {number} [props.total] - one amount shared by every row (e.g. 10
 *   pieces split between workers): ticking a row fills in what is still left
 *   (empty when nothing is), quantities already entered never change by
 *   themselves, and the footer shows what is left
 * @param {(item: Object) => React.ReactNode} [props.renderDetails] - more
 *   fields for a picked row, shown under it (e.g. that worker's due date)
 */
const QuantityAllocator = ({
  id,
  items = [],
  value = {},
  onChange,
  label = '',
  helperText = '',
  quantityLabel = 'Quantity',
  unit = 'pcs',
  errors = {},
  error = '',
  disabled = false,
  emptyText = 'Nothing to pick.',
  total,
  renderDetails = null,
}) => {
  const shared = Number.isFinite(total);
  const pickable = items.filter((item) => item.max > 0);
  const pickedCount = pickable.filter((item) => value[item.key] !== undefined).length;
  const sum = allocatedTotal(value);
  const remaining = shared ? total - sum : 0;
  const allPicked = pickable.length > 0 && pickedCount === pickable.length;

  const setRow = (key, text) => {
    const next = { ...value };
    if (text === null) delete next[key];
    else next[key] = text;
    onChange(next);
  };

  const toggleRow = (item, checked) => {
    const start = shared ? Math.min(Math.max(remaining, 0), item.max) : item.max;
    // Nothing left to share: ticked but empty, for a number to be typed.
    setRow(item.key, checked ? (start > 0 ? String(start) : '') : null);
  };

  // Shared total: only "Clear all" - there is no one right split for everyone.
  const canClear = shared ? pickedCount > 0 : allPicked;
  const toggleAll = () => {
    if (canClear) onChange({});
    else onChange(Object.fromEntries(pickable.map((item) => [item.key, value[item.key] ?? String(item.max)])));
  };

  // A group heading shows above the first row of each run of the same group.
  const startsGroup = items.map((item, i) => !!item.group && item.group !== items[i - 1]?.group);
  return (
    <div className="space-y-2">
      {(label || helperText || pickable.length > 1) && (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div className="min-w-0">
            {label && <p className="text-sm font-medium text-gray-700">{label}</p>}
            {helperText && <p className="text-xs text-gray-500">{helperText}</p>}
          </div>
          {pickable.length > 1 && (!shared || canClear) && (
            <button
              type="button"
              onClick={toggleAll}
              disabled={disabled}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 focus:outline-none focus:underline disabled:opacity-50"
            >
              {canClear ? 'Clear all' : 'Pick all'}
            </button>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-sm text-gray-500">{emptyText}</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 bg-white">
          {items.map((item, index) => {
            const picked = value[item.key] !== undefined;
            const rowError = errors[item.key];
            const blocked = item.max <= 0;
            const showGroup = startsGroup[index];
            return (
              <li key={item.key}>
                {showGroup && (
                  <p className="bg-gray-50 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-gray-500">{item.group}</p>
                )}
                <div className={`flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center ${blocked ? 'opacity-60' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <Checkbox
                      id={`${id}-${item.key}-check`}
                      checked={picked}
                      disabled={disabled || blocked}
                      label={item.label}
                      description={blocked ? item.disabledReason : item.sublabel}
                      onChange={(e) => toggleRow(item, e.target.checked)}
                    />
                  </div>
                  {!blocked && (
                    <div className="flex items-center gap-2 pl-7 sm:pl-0">
                      <input
                        id={`${id}-${item.key}-qty`}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        aria-label={`${quantityLabel} - ${typeof item.label === 'string' ? item.label : item.key}`}
                        aria-invalid={rowError ? 'true' : undefined}
                        value={value[item.key] ?? ''}
                        placeholder="0"
                        disabled={disabled}
                        onChange={(e) => {
                          const text = digitsOnly(e.target.value, String(item.max).length);
                          setRow(item.key, text === '' ? (picked ? '' : null) : text);
                        }}
                        onBlur={() => {
                          if (picked && (value[item.key] === '' || Number(value[item.key]) === 0)) setRow(item.key, null);
                        }}
                        className={`w-20 rounded-lg border px-2 py-1.5 text-right text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500 ${rowError ? 'border-red-400' : 'border-gray-300'}`}
                      />
                      {!shared && <span className="whitespace-nowrap text-xs text-gray-500">of {item.max} {unit}</span>}
                      {shared && <span className="whitespace-nowrap text-xs text-gray-500">{unit}</span>}
                    </div>
                  )}
                </div>
                {rowError && <p className="px-3 pb-2 text-xs text-red-600" role="alert">{rowError}</p>}
                {picked && !blocked && renderDetails && (
                  <div className="border-t border-dashed border-gray-200 bg-gray-50/70 px-3 py-3">{renderDetails(item)}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center justify-between text-xs text-gray-500">
        {shared ? (
          <span aria-live="polite" className={remaining < 0 ? 'font-semibold text-red-600' : remaining === 0 ? 'font-medium text-green-700' : ''}>
            {sum} of {total} {unit} given · {remaining < 0 ? `${-remaining} too many` : `${remaining} left`}
          </span>
        ) : (
          <span aria-live="polite">{pickedCount} picked · {sum} {unit} in all</span>
        )}
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
};

export default QuantityAllocator;
