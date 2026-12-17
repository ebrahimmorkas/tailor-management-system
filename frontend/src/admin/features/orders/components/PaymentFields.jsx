import InputField from '../../../../components/common/InputField/InputField';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import { formatAmount } from '../../../../utils/price';
import { PAYMENT_METHODS } from '../orderPayment';

// Not compulsory, so "Not set" is always a choice.
const METHOD_OPTIONS = [{ value: '', label: 'Not set' }, ...PAYMENT_METHODS];

const MethodPicker = ({ label, value, onChange }) => (
  <div>
    <p className="mb-1 text-sm font-medium text-gray-700">{label}</p>
    <SegmentedControl ariaLabel={label} size="md" fullWidth options={METHOD_OPTIONS} value={value} onChange={onChange} />
  </div>
);

const Figure = ({ label, cents, strong = false }) => (
  <div className="flex items-baseline justify-between gap-3 sm:block">
    <dt className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</dt>
    <dd className={`tabular-nums ${strong ? 'text-lg font-semibold text-blue-700' : 'text-base font-medium text-gray-900'}`}>{formatAmount(cents)}</dd>
  </div>
);

/**
 * The order's payment: an optional advance and how it was paid, and how the
 * rest will be paid (e.g. advance in cash, remaining by GPay). A method is
 * only asked for while there is an amount for it.
 *
 * @param {Object} props.value - form state (orderPayment.js)
 * @param {(patch: Object) => void} props.onChange
 * @param {number} props.totalCents - the order's total
 * @param {{ advanceCents, balanceCents, error }} props.summary - paymentSummary's result
 * @param {(text: string) => string} props.sanitizeAdvance
 */
const PaymentFields = ({ value, onChange, totalCents, summary, sanitizeAdvance }) => (
  <div className="space-y-4">
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <InputField
        id="order-advance"
        name="advance"
        label="Advance (optional)"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        value={value.advance}
        error={summary.error}
        onChange={(e) => onChange({ advance: sanitizeAdvance(e.target.value) })}
        className="w-full min-w-0"
      />
      {summary.advanceCents > 0 && (
        <MethodPicker label="Advance paid by" value={value.advanceMethod} onChange={(advanceMethod) => onChange({ advanceMethod })} />
      )}
      {summary.balanceCents > 0 && (
        <MethodPicker
          label={summary.advanceCents > 0 ? 'Remaining paid by' : 'Payment method'}
          value={value.balanceMethod}
          onChange={(balanceMethod) => onChange({ balanceMethod })}
        />
      )}
    </div>
    <dl className="grid grid-cols-1 gap-2 rounded-lg bg-gray-50 px-4 py-3 sm:grid-cols-3">
      <Figure label="Grand total" cents={totalCents} />
      <Figure label="Advance" cents={summary.advanceCents} />
      <Figure label="Remaining" cents={summary.balanceCents} strong />
    </dl>
  </div>
);

export default PaymentFields;
