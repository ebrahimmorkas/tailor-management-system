import { useEffect, useRef, useState } from 'react';
import InputField from '../InputField/InputField';
import Dropdown from '../DropDown/Dropdown';
import Button from '../Buttons/Button';
import MoveButtons from '../MoveButtons';

let keySeed = 0;
/**
 * A new list row: { key, value, ...extra }. Use it to build the initial
 * `items` too; `extra` carries the extraField value (e.g. { price: '450' })
 * and anything else the parent keeps on a row (e.g. a saved record's id).
 */
export const createOrderedListItem = (value = '', extra = {}) => {
  keySeed += 1;
  return { ...extra, key: `item-${Date.now().toString(36)}-${keySeed}`, value };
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
 * @param {Object} [props.extraField] - an optional second box on every row
 *   (e.g. a price next to a name), stored on each item under `extraField.key`.
 *   Side by side from the sm breakpoint, stacked below it.
 * @param {string} props.extraField.key - item property, e.g. 'price'
 * @param {string} props.extraField.label - e.g. 'Price' (placeholder + accessible name)
 * @param {string} [props.extraField.placeholder] - defaults to the label
 * @param {string} [props.extraField.inputMode] - e.g. 'decimal'
 * @param {number} [props.extraField.maxLength]
 * @param {boolean} [props.extraField.required] - adds a * to the placeholder
 * @param {(text: string) => string} [props.extraField.sanitize] - applied to every keystroke
 * @param {Object<number, string>} [props.extraErrors] - error of the extra box per row index
 * @param {Array<{ value: string, label: string, disabled?: boolean }>} [props.options] - when
 *   given, every row PICKS one of these (a searchable dropdown) instead of
 *   typing; an option picked on another row cannot be picked again. Rows
 *   start empty; `placeholder` shows on an empty row (or the row's own
 *   `placeholder` property, e.g. the old text of a row to re-pick).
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
  extraField = null,
  extraErrors = {},
  options = null,
}) => {
  const labelOf = (value) => options?.find((option) => option.value === value)?.label || value;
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
    const item = createOrderedListItem('', extraField ? { [extraField.key]: '' } : {});
    const next = [...items.slice(0, index), item, ...items.slice(index)];
    onChange(next);
    setFocusKey(item.key);
  };

  // field: 'value' (the main box) or extraField.key.
  const updateAt = (index, value, field = 'value') => {
    onChange(items.map((item, i) => (i === index ? { ...item, [field]: value } : item)));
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

  // Options for one row: those picked on other rows are disabled.
  const optionsFor = (index) => {
    const taken = new Set(items.filter((_, i) => i !== index).map((item) => item.value).filter(Boolean));
    return options.map((option) => (taken.has(option.value) ? { ...option, disabled: true } : option));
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
                <div className={`min-w-0 flex-1 ${extraField ? 'flex flex-col gap-2 sm:flex-row sm:items-start' : ''}`}>
                  <div className="min-w-0 flex-1">
                    {options ? (
                      <Dropdown
                        id={`${id}-${index}`}
                        name={`${id}-${index}`}
                        options={optionsFor(index)}
                        value={item.value || ''}
                        placeholder={item.placeholder || placeholder}
                        disabled={disabled}
                        searchable
                        error={rowError}
                        onChange={(value) => updateAt(index, value || '')}
                      />
                    ) : (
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
                        className="w-full"
                        onChange={(e) => updateAt(index, e.target.value)}
                        onKeyDown={(e) => handleKeyDown(e, index)}
                      />
                    )}
                  </div>
                  {extraField && (
                    <div className="w-full min-w-0 sm:w-32 sm:shrink-0">
                      <InputField
                        id={`${id}-${index}-${extraField.key}`}
                        name={`${id}-${index}-${extraField.key}`}
                        value={item[extraField.key] ?? ''}
                        placeholder={`${extraField.placeholder || extraField.label}${extraField.required ? ' *' : ''}`}
                        maxLength={extraField.maxLength}
                        inputMode={extraField.inputMode}
                        disabled={disabled}
                        autoComplete="off"
                        aria-label={`${extraField.label} of ${item.value || rowLabel}`}
                        aria-required={extraField.required || undefined}
                        error={extraErrors[index]}
                        className="w-full"
                        onChange={(e) => updateAt(
                          index,
                          extraField.sanitize ? extraField.sanitize(e.target.value) : e.target.value,
                          extraField.key
                        )}
                        onKeyDown={(e) => handleKeyDown(e, index)}
                      />
                    </div>
                  )}
                </div>
                <div className="mt-1.5 flex shrink-0 items-center gap-1">
                  <MoveButtons
                    itemLabel={(item.value && labelOf(item.value)) || rowLabel}
                    isFirst={index === 0}
                    isLast={index === items.length - 1}
                    disabled={disabled}
                    onMove={(direction) => moveAt(index, direction)}
                  />
                  <button
                    type="button"
                    onClick={() => removeAt(index)}
                    disabled={disabled || atMin}
                    aria-label={`Remove ${(item.value && labelOf(item.value)) || rowLabel}`}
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
