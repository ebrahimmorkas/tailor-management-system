import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import TextArea from '../../../../components/common/TextArea/TextArea';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import { startOfToday } from '../../../../utils/date';

export const NOTE_MAX_LENGTH = 500;

/**
 * The fields every stock entry has: reason (when the kind has reasons), the
 * date it happened (today or earlier) and an optional note.
 *
 * @param {string} props.idPrefix
 * @param {Array<{ value, label }>} [props.reasons] - omit = no reason field
 * @param {{ reason, date, note }} props.value
 * @param {(value) => void} props.onChange
 * @param {{ reason?, date?, note? }} [props.errors]
 * @param {boolean} [props.disabled]
 */
const EntryDetailsFields = ({ idPrefix, reasons, value, onChange, errors = {}, disabled = false }) => {
  const set = (field, next) => onChange({ ...value, [field]: next });
  return (
    <div className="space-y-4">
      <div className={`grid grid-cols-1 gap-4 ${reasons ? 'sm:grid-cols-2' : ''}`}>
        {reasons && (
          <Dropdown
            id={`${idPrefix}-reason`}
            label="Reason"
            required
            options={reasons}
            value={value.reason}
            placeholder="Select reason"
            disabled={disabled}
            error={errors.reason}
            onChange={(next) => set('reason', next || '')}
          />
        )}
        <DatePicker
          label="Date"
          name={`${idPrefix}-date`}
          value={value.date || undefined}
          maxDate={startOfToday()}
          disabled={disabled}
          error={errors.date}
          helperText="When it happened - today or earlier."
          onChange={(date) => set('date', date)}
        />
      </div>
      <TextArea
        label="Note (optional)"
        name={`${idPrefix}-note`}
        id={`${idPrefix}-note`}
        value={value.note}
        maxLength={NOTE_MAX_LENGTH}
        rows={2}
        showCharCount
        disabled={disabled}
        placeholder="e.g. Bill no. 245, Order 1032"
        onChange={(e) => set('note', e.target.value)}
      />
      {errors.note && <p className="text-sm text-red-600">{errors.note}</p>}
    </div>
  );
};

export default EntryDetailsFields;
