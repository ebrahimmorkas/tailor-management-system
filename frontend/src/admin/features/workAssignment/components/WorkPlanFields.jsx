import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import { PRIORITIES, dateOf, dayOf } from '../constants/workAssignment';

/**
 * When one worker's work starts and must be done, when it was given, and its
 * priority. Days are 'YYYY-MM-DD' (null = not set).
 *
 * @param {{ priority, startDate, endDate, givenDate? }} props.value
 * @param {(patch: Object) => void} props.onChange
 * @param {{ endDate?: string, givenDate?: string }} [props.errors]
 * @param {{ min: string, max: string, label: string }} [props.given] - show the
 *   given date, between these days; left out = no such field
 * @param {string} [props.minEndDay] - earliest due day while there is no start date
 * @param {boolean} [props.disabled]
 */
const WorkPlanFields = ({ value, onChange, errors = {}, given = null, minEndDay = null, disabled = false }) => (
  <div className="space-y-3">
    <div className={`grid grid-cols-1 gap-3 ${given ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
      <DatePicker
        label="Due date"
        value={value.endDate || null}
        minDate={dateOf(value.startDate || minEndDay)}
        clearable
        disabled={disabled}
        error={errors.endDate || ''}
        onChange={(date) => onChange({ endDate: dayOf(date) })}
      />
      <DatePicker
        label="Start date"
        value={value.startDate || null}
        maxDate={dateOf(value.endDate)}
        clearable
        disabled={disabled}
        onChange={(date) => onChange({ startDate: dayOf(date) })}
      />
      {given && (
        <DatePicker
          label={given.label}
          value={value.givenDate || null}
          minDate={dateOf(given.min)}
          maxDate={dateOf(given.max)}
          clearable={false}
          disabled={disabled}
          error={errors.givenDate || ''}
          onChange={(date) => onChange({ givenDate: dayOf(date) || given.max })}
        />
      )}
    </div>
    <div>
      <p className="mb-1 text-sm font-medium text-gray-700">Priority</p>
      <SegmentedControl ariaLabel="Priority" options={PRIORITIES} value={value.priority} disabled={disabled} onChange={(priority) => onChange({ priority })} />
    </div>
  </div>
);

export default WorkPlanFields;
