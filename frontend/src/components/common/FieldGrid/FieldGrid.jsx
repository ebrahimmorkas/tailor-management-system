import { memo, useCallback } from 'react';
import InputField from '../InputField/InputField';

const DEFAULT_GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5';

// One input. Memoised: typing in one field re-renders only that field, so a
// grid of many fields (or many grids on one screen) stays fast.
const FieldGridItem = memo(({ field, value, error, onChange, maxLength, disabled, inputId, inputMode }) => {
  const handleChange = useCallback((event) => onChange(field.key, event.target.value), [onChange, field.key]);
  return (
    <InputField
      id={inputId}
      name={inputId}
      label={field.label}
      placeholder={field.placeholder || ''}
      value={value}
      onChange={handleChange}
      maxLength={maxLength}
      disabled={disabled}
      error={error || ''}
      inputMode={inputMode}
      autoComplete="off"
      className="w-full min-w-0"
    />
  );
});
FieldGridItem.displayName = 'FieldGridItem';

/**
 * A responsive grid of labelled text inputs driven by a list of fields - for
 * any "fill in a value for each of these" form (measurements, specifications,
 * custom attributes, ...).
 *
 *   <FieldGrid
 *     idPrefix="kurta-1"
 *     fields={[{ key: 'm1', label: 'Chest', placeholder: 'CH' }]}
 *     values={{ m1: '38' }}
 *     onChange={(key, value) => ...}
 *     maxLength={50}
 *   />
 *
 * @param {Object} props
 * @param {Array<{ key: string, label: string, placeholder?: string }>} props.fields
 * @param {Object<string, string>} props.values - key -> text (missing = '')
 * @param {(key: string, value: string) => void} props.onChange - keep it stable (useCallback) for best performance
 * @param {string} props.idPrefix - makes every input id unique on the page
 * @param {Object<string, string>} [props.errors] - key -> message
 * @param {number} [props.maxLength]
 * @param {boolean} [props.disabled]
 * @param {string} [props.inputMode] - mobile keyboard hint (e.g. "text", "decimal")
 * @param {string} [props.className] - replaces the default responsive grid classes
 * @param {React.ReactNode} [props.emptyText] - shown when there are no fields
 */
const FieldGrid = ({
  fields,
  values,
  onChange,
  idPrefix,
  errors = null,
  maxLength = null,
  disabled = false,
  inputMode = 'text',
  className = DEFAULT_GRID,
  emptyText = null,
}) => {
  if (!fields.length) {
    return emptyText ? <p className="text-sm text-gray-500">{emptyText}</p> : null;
  }
  return (
    <div className={className}>
      {fields.map((field) => (
        <FieldGridItem
          key={field.key}
          field={field}
          value={values?.[field.key] ?? ''}
          error={errors?.[field.key]}
          onChange={onChange}
          maxLength={maxLength}
          disabled={disabled}
          inputId={`${idPrefix}-${field.key}`}
          inputMode={inputMode}
        />
      ))}
    </div>
  );
};

export default FieldGrid;
