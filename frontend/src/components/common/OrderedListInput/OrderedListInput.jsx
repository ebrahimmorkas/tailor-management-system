import { useEffect, useRef, useState } from 'react';
import InputField from '../InputField/InputField';
import Button from '../Buttons/Button';
import MoveButtons from '../MoveButtons';

let keySeed = 0;
/** A new list row: { key, value }. Use it to build the initial `items` too. */
export const createOrderedListItem = (value = '') => {
  keySeed += 1;
  return { key: `item-${Date.now().toString(36)}-${keySeed}`, value };
};

const RemoveIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
  </svg>
);

/**
 * An ordered list of short text entries the user types, adds, removes and
 * moves up / down (e.g. the steps of a flow, checklist items, options).
 * Controlled: the parent keeps `items` and receives every change.
 *
 * Enter in a row adds a new row right after it (while under maxItems).
 *
 * @param {string} props.id - id prefix for the inputs (rows get `${id}-${index}`)
 * @param {string} [props.label] - label above the list
 * @param {string} [props.helperText] - hint under the label
 * @param {Array<{ key: string, value: string }>} props.items - rows in order (see createOrderedListItem)
 * @param {(items: Array<{ key, value }>) => void} props.onChange
 * @param {number} [props.maxItems] - most rows (Add is disabled at it); omit = no limit
 * @param {number} [props.minItems=0] - fewest rows (Remove is disabled at it)
 * @param {number} [props.maxLength] - per-row character limit
 * @param {string} [props.itemNoun='item'] - singular noun for labels ("step" -> "Step 2", "Add step")
 * @param {string} [props.placeholder] - placeholder of every row
 * @param {Object<number, string>} [props.itemErrors] - error per row index
 * @param {string} [props.error] - error for the list as a whole
 * @param {boolean} [props.required]
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.numbered=true] - show the 1, 2, 3 position badges
 */
const OrderedListInput = ({
  id,
  label = '',
  helperText = '',
  items = [],
  onChange,
  maxItems,
  minItems = 0,
  maxLength,
  itemNoun = 'item',
  placeholder = '',
  itemErrors = {},
  error = '',
  required = false,
  disabled = false,
  numbered = true,
}) => {
  // The row to focus after an add / move (by key, so it survives re-renders).
  const [focusKey, setFocusKey] = useState(null);
  const listRef = useRef(null);
  const atMax = maxItems !== undefined && maxItems !== null && items.length >= maxItems;
  const atMin = items.length <= minItems;
  const noun = itemNoun.charAt(0).toUpperCase() + itemNoun.slice(1);

  useEffect(() => {
    if (!focusKey || !listRef.current) return;
    const input = listRef.current.querySelector(`[data-item-key="${focusKey}"]`);
    if (input) input.focus();
    setFocusKey(null);
  }, [focusKey, items]);

  const addAt = (index) => {
    if (atMax || disabled) return;
    const item = createOrderedListItem('');
    const next = [...items.slice(0, index), item, ...items.slice(index)];
    onChange(next);
    setFocusKey(item.key);
  };

  const updateAt = (index, value) => {
    onChange(items.map((item, i) => (i === index ? { ...item, value } : item)));
  };

  const removeAt = (index) => {
    if (atMin || disabled) return;
    const next = items.filter((_, i) => i !== index);
    onChange(next);
    const neighbour = next[Math.min(index, next.length - 1)];
    if (neighbour) setFocusKey(neighbour.key);
  };

  const moveAt = (index, direction) => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const handleKeyDown = (event, index) => {
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      // Never submit the surrounding form from a row.
      event.preventDefault();
      addAt(index + 1);
    }
  };

  const counter = maxItems !== undefined && maxItems !== null ? `${items.length} / ${maxItems}` : `${items.length}`;

  return (
    <div className="space-y-2">
      {(label || helperText) && (
        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            {label && (
              <p className="text-sm font-medium text-gray-700">
                {label}
                {required && <span className="ml-0.5 text-red-500" aria-hidden="true">*</span>}
              </p>
            )}
            {helperText && <p className="text-xs text-gray-500">{helperText}</p>}
          </div>
          <span className="shrink-0 text-xs tabular-nums text-gray-500" aria-live="polite">{counter}</span>
        </div>
      )}

      {items.length > 0 && (
        <ol ref={listRef} className="space-y-2" aria-label={label || `${noun}s`}>
          {items.map((item, index) => {
            const rowLabel = `${noun} ${index + 1}`;
            const rowError = itemErrors[index];
            return (
              <li key={item.key} className="flex items-start gap-2">
                {numbered && (
                  <span
                    className="mt-2 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700"
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <InputField
                    id={`${id}-${index}`}
                    name={`${id}-${index}`}
                    value={item.value}
                    placeholder={placeholder}
                    maxLength={maxLength}
                    disabled={disabled}
                    autoComplete="off"
                    aria-label={rowLabel}
                    data-item-key={item.key}
                    error={rowError}
                    onChange={(e) => updateAt(index, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(e, index)}
                  />
                </div>
                <div className="mt-1.5 flex shrink-0 items-center gap-1">
                  <MoveButtons
                    itemLabel={item.value || rowLabel}
                    isFirst={index === 0}
                    isLast={index === items.length - 1}
                    disabled={disabled}
                    onMove={(direction) => moveAt(index, direction)}
                  />
                  <button
                    type="button"
                    onClick={() => removeAt(index)}
                    disabled={disabled || atMin}
                    aria-label={`Remove ${item.value || rowLabel}`}
                    title="Remove"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-500 transition-colors hover:bg-red-50 hover:text-red-600 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <RemoveIcon />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}

      <Button
        variant="outline"
        size="sm"
        onClick={() => addAt(items.length)}
        disabled={disabled || atMax}
        title={atMax ? `You can add at most ${maxItems} ${itemNoun}s` : undefined}
        className="w-full sm:w-auto"
      >
        + Add {itemNoun}
      </Button>
    </div>
  );
};

export default OrderedListInput;
