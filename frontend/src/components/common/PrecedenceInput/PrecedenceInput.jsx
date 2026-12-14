import InputField from '../InputField/InputField';
import { PRECEDENCE_MAX } from './precedence';

/**
 * "Precedence" field for a list with a vendor-chosen order. Digits only.
 * Empty = let the server decide (create: last; edit: keep its place).
 *
 * @param {string} props.id
 * @param {string} props.value - digits as typed ('' = empty)
 * @param {(value: string) => void} props.onChange
 * @param {boolean} props.isEdit
 * @param {number} [props.total] - rows in the list now (for the hint)
 * @param {string} [props.error]
 * @param {boolean} [props.disabled]
 * @param {string} [props.hint] - overrides the default hint
 */
const PrecedenceInput = ({ id, value, onChange, isEdit, total, error, disabled = false, hint }) => {
  const last = isEdit ? total : (total ?? 0) + 1;
  const defaultHint = isEdit
    ? `1 = first${last ? `, ${last} = last` : ''}. The others shift to make room.`
    : `1 = first. Leave empty to add it at the end${last ? ` (precedence ${last})` : ''}.`;

  return (
    <div>
      <InputField
        label="Precedence"
        name="precedence"
        id={id}
        inputMode="numeric"
        placeholder={isEdit ? '' : 'Last'}
        value={value}
        maxLength={String(PRECEDENCE_MAX).length}
        autoComplete="off"
        disabled={disabled}
        error={error}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, String(PRECEDENCE_MAX).length))}
      />
      <p className="mt-1 text-xs text-gray-500">{hint || defaultHint}</p>
    </div>
  );
};

export default PrecedenceInput;
