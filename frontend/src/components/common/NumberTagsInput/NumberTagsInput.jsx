import { useState } from 'react';
import Button from '../Buttons/Button';
import { formatNumber, sanitizeDecimalInput, decimalTextToNumber } from '../../../utils/number';

const RemoveIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
  </svg>
);

/**
 * A set of numbers the user types and removes, shown as chips, smallest
 * first, no duplicates (e.g. roll sizes 30 m, 45 m, 55.5 m; standard sizes;
 * pack quantities). Several can be added at once: "30, 45 55" adds three.
 * Controlled: the parent keeps `values` and receives every change.
 *
 * @param {string} props.id - id of the entry box
 * @param {string} [props.label]
 * @param {string} [props.helperText] - hint under the label
 * @param {number[]} props.values - the numbers, any order (shown sorted)
 * @param {(values: number[]) => void} props.onChange - always sorted, unique
 * @param {string} [props.unit] - shown after each number, e.g. 'm'
 * @param {number} [props.min] - smallest allowed number
 * @param {number} [props.max] - largest allowed number
 * @param {number} [props.decimals=2] - decimals allowed (0 = whole numbers)
 * @param {number} [props.maxItems] - most numbers; omit = no limit
 * @param {string} [props.placeholder]
 * @param {string} [props.addLabel='Add']
 * @param {string} [props.emptyText] - shown when there are no numbers
 * @param {string} [props.error] - error for the set as a whole (e.g. from the server)
 * @param {boolean} [props.disabled] - view only: no entry box, no remove buttons
 */
const NumberTagsInput = ({
  id,
  label = '',
  helperText = '',
  values = [],
  onChange,
  unit = '',
  min,
  max,
  decimals = 2,
  maxItems,
  placeholder = '',
  addLabel = 'Add',
  emptyText = 'None added yet.',
  error = '',
  disabled = false,
}) => {
  const [text, setText] = useState('');
  const [entryError, setEntryError] = useState('');
  const sorted = [...values].sort((a, b) => a - b);
  const atMax = maxItems !== undefined && maxItems !== null && sorted.length >= maxItems;
  const suffix = unit ? ` ${unit}` : '';
  const shownError = entryError || error;

  // "30, 45 55" -> [30, 45, 55]; the first problem found stops the add.
  const parseEntry = (raw) => {
    const parts = raw.split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) return { error: 'Type a number first.' };
    const numbers = [];
    for (const part of parts) {
      const value = decimalTextToNumber(part, decimals);
      if (value === null) {
        return { error: decimals > 0 ? `"${part}" is not a number with at most ${decimals} decimals.` : `"${part}" is not a whole number.` };
      }
      if (min !== undefined && value < min) return { error: `${formatNumber(value, decimals)}${suffix} is too small - the minimum is ${formatNumber(min, decimals)}${suffix}.` };
      if (max !== undefined && value > max) return { error: `${formatNumber(value, decimals)}${suffix} is too large - the maximum is ${formatNumber(max, decimals)}${suffix}.` };
      numbers.push(value);
    }
    return { numbers };
  };

  const add = () => {
    if (disabled || atMax) return;
    const parsed = parseEntry(text);
    if (parsed.error) {
      setEntryError(parsed.error);
      return;
    }
    const existing = new Set(sorted);
    const fresh = [...new Set(parsed.numbers)].filter((value) => !existing.has(value));
    if (!fresh.length) {
      setEntryError(`${parsed.numbers.map((value) => `${formatNumber(value, decimals)}${suffix}`).join(', ')} ${parsed.numbers.length === 1 ? 'is' : 'are'} already in the list.`);
      return;
    }
    if (maxItems !== undefined && maxItems !== null && sorted.length + fresh.length > maxItems) {
      setEntryError(`You can add at most ${maxItems} values.`);
      return;
    }
    onChange([...sorted, ...fresh].sort((a, b) => a - b));
    setText('');
    setEntryError('');
  };

  const remove = (value) => {
    if (disabled) return;
    onChange(sorted.filter((item) => item !== value));
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      // Never submit the surrounding form from here.
      event.preventDefault();
      add();
    }
  };

  return (
    <div className="space-y-2">
      {(label || helperText) && (
        <div className="min-w-0">
          {label && <label htmlFor={id} className="block text-sm font-medium text-gray-700">{label}</label>}
          {helperText && <p className="text-xs text-gray-500">{helperText}</p>}
        </div>
      )}

      {!disabled && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <div className="relative">
              <input
                id={id}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={text}
                placeholder={placeholder}
                disabled={atMax}
                aria-invalid={!!shownError}
                aria-describedby={shownError ? `${id}-error` : undefined}
                onChange={(e) => {
                  // Digits, one dot per number, and separators between numbers.
                  const cleaned = e.target.value
                    .split(/([\s,;]+)/)
                    .map((piece, i) => (i % 2 ? piece : sanitizeDecimalInput(piece, { decimals, maxWholeDigits: 9 })))
                    .join('');
                  setText(cleaned);
                  if (entryError) setEntryError('');
                }}
                onKeyDown={handleKeyDown}
                className={`w-full rounded-lg border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 disabled:cursor-not-allowed disabled:bg-gray-50 ${
                  shownError ? 'border-red-400 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'
                } ${unit ? 'pr-10' : ''}`}
              />
              {unit && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-gray-400">{unit}</span>}
            </div>
          </div>
          <Button variant="outline" onClick={add} disabled={atMax || !text.trim()}>
            {addLabel}
          </Button>
        </div>
      )}

      {shownError && <p id={`${id}-error`} className="text-sm text-red-600" role="alert">{shownError}</p>}

      {sorted.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-sm text-gray-500">{emptyText}</p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label={label || 'Values'}>
          {sorted.map((value) => (
            <li
              key={value}
              className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 py-1 pl-3 pr-1 text-sm font-medium text-blue-800 tabular-nums"
            >
              <span className={disabled ? 'pr-2' : ''}>{formatNumber(value, decimals)}{suffix}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => remove(value)}
                  className="rounded-full p-1 text-blue-500 hover:bg-blue-100 hover:text-blue-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  aria-label={`Remove ${formatNumber(value, decimals)}${suffix}`}
                  title="Remove"
                >
                  <RemoveIcon />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {maxItems !== undefined && maxItems !== null && !disabled && (
        <p className="text-xs text-gray-500">{sorted.length} / {maxItems}</p>
      )}
    </div>
  );
};

export default NumberTagsInput;
