import { useEffect, useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Spinner from '../../../../components/common/Spinner/Spinner';
import Switch from '../../../../components/common/Switch/Switch';
import { useErrorToast } from '../../../../components/common/Toast';
import { formatNumber, sanitizeDecimalInput, decimalTextToNumber } from '../../../../utils/number';
import { pickedDayToIso } from '../../../../utils/date';
import * as stockApi from '../api/fabricStockApi';
import EntryDetailsFields from './EntryDetailsFields';
import BeforeAfter from './BeforeAfter';
import { meters } from '../stockFormat';

const ROLLS_PER_ENTRY_MAX = 500;
const round2 = (value) => Math.round(value * 100) / 100;

const MODES = {
  decrease: {
    title: 'Decrease stock',
    submit: 'Take out',
    inputLabel: 'Take (m)',
    help: 'Type the meters cut from a roll (e.g. 3.5), or press "All" to take the whole roll out.',
    empty: 'This fabric has no rolls in stock.',
  },
  adjust: {
    title: 'Adjust stock',
    submit: 'Save adjustment',
    inputLabel: 'Meters left',
    help: 'Type the meters you actually counted in a roll. Leave a roll empty to keep it as it is.',
    empty: 'This fabric has no rolls in stock. Turn on "Show used-up rolls" to correct one.',
  },
};

const STATE_STYLE = {
  full: { label: 'Full', bar: 'bg-green-500', badge: 'bg-green-50 text-green-700' },
  open: { label: 'Open', bar: 'bg-blue-500', badge: 'bg-blue-50 text-blue-700' },
  finished: { label: 'Used up', bar: 'bg-gray-300', badge: 'bg-gray-100 text-gray-600' },
};

/**
 * Decrease (cut meters / take whole rolls out) or Adjust (set counted meters)
 * on a fabric's individual rolls, with a live before -> after.
 *
 * @param {'decrease'|'adjust'} props.mode
 * @param {Object} props.fabric - the stock row ({ _id, name, code, totalMeters, totalRolls })
 * @param {Array<{ value, label }>} [props.reasons] - decrease reasons
 * @param {number|null} props.lowStockThreshold
 * @param {(message: string) => void} props.onDone
 * @param {Function} props.onClose
 */
const RollChangeModal = ({ mode, fabric, reasons, lowStockThreshold, onDone, onClose }) => {
  const copy = MODES[mode];
  const isDecrease = mode === 'decrease';
  const toastErrors = useErrorToast();
  const [rolls, setRolls] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [showFinished, setShowFinished] = useState(false);
  const [sizeFilter, setSizeFilter] = useState('all');
  // rollId -> typed text.
  const [values, setValues] = useState({});
  const [details, setDetails] = useState({ reason: '', date: null, note: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setRolls(null);
    setLoadError('');
    stockApi.getRolls(fabric._id, { includeFinished: !isDecrease && showFinished }, controller.signal)
      .then((result) => setRolls(result.rolls))
      .catch((err) => {
        if (err?.name !== 'AbortError') setLoadError(err.message || 'Could not load the rolls.');
      });
    return () => controller.abort();
  }, [fabric._id, isDecrease, showFinished]);

  const sizes = useMemo(() => [...new Set((rolls || []).map((roll) => roll.rollSize))], [rolls]);
  const shown = useMemo(
    () => (rolls || []).filter((roll) => sizeFilter === 'all' || roll.rollSize === Number(sizeFilter)),
    [rolls, sizeFilter]
  );

  // Per roll: { after } or { error } for every roll with something typed.
  const changes = useMemo(() => {
    const result = {};
    (rolls || []).forEach((roll) => {
      const text = values[roll._id];
      if (text === undefined || text === '') return;
      const value = decimalTextToNumber(text, 2);
      if (value === null) {
        result[roll._id] = { error: 'Up to 2 decimals.' };
      } else if (isDecrease) {
        if (value <= 0) result[roll._id] = { error: 'More than 0.' };
        else if (value > roll.remainingMeters + 1e-9) result[roll._id] = { error: `Only ${formatNumber(roll.remainingMeters)} m left.` };
        else result[roll._id] = { after: round2(roll.remainingMeters - value), value };
      } else if (value > roll.rollSize + 1e-9) {
        result[roll._id] = { error: `At most ${formatNumber(roll.rollSize)} m.` };
      } else if (Math.abs(value - roll.remainingMeters) > 1e-9) {
        result[roll._id] = { after: value, value };
      }
    });
    return result;
  }, [rolls, values, isDecrease]);

  const valid = (rolls || []).filter((roll) => changes[roll._id] && changes[roll._id].after !== undefined);
  const before = { meters: fabric.totalMeters ?? 0, rolls: fabric.totalRolls ?? 0 };
  const after = valid.reduce((acc, roll) => {
    const next = changes[roll._id].after;
    return {
      meters: round2(acc.meters + next - roll.remainingMeters),
      rolls: acc.rolls + (roll.remainingMeters > 0 && next <= 0 ? -1 : 0) + (roll.remainingMeters <= 0 && next > 0 ? 1 : 0),
    };
  }, before);

  const setValue = (rollId, text) => {
    setValues((prev) => ({ ...prev, [rollId]: sanitizeDecimalInput(text, { decimals: 2, maxWholeDigits: 7 }) }));
    if (errors.lines || errors.form) setErrors((prev) => ({ ...prev, lines: '', form: '' }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = {};
    if (Object.values(changes).some((change) => change.error)) found.lines = 'Fix the highlighted rolls.';
    else if (valid.length === 0) found.lines = isDecrease ? 'Type the meters to take from at least one roll.' : 'Change the meters of at least one roll.';
    else if (valid.length > ROLLS_PER_ENTRY_MAX) found.lines = `At most ${ROLLS_PER_ENTRY_MAX} rolls in one entry.`;
    if (isDecrease && !details.reason) found.reason = 'Pick a reason.';
    setErrors(found);
    if (Object.keys(found).length) {
      toastErrors(found);
      return;
    }
    setSaving(true);
    try {
      const common = { note: details.note.trim(), entryDate: pickedDayToIso(details.date) };
      if (isDecrease) {
        await stockApi.decreaseStock(fabric._id, {
          ...common,
          reason: details.reason,
          lines: valid.map((roll) => ({ rollId: roll._id, meters: changes[roll._id].value })),
        });
      } else {
        await stockApi.adjustStock(fabric._id, {
          ...common,
          lines: valid.map((roll) => ({ rollId: roll._id, remainingMeters: changes[roll._id].value })),
        });
      }
      const change = round2(after.meters - before.meters);
      onDone(isDecrease
        ? `${meters(Math.abs(change))} taken out of "${fabric.name}".`
        : `Stock of "${fabric.name}" adjusted (${change >= 0 ? '+' : '−'}${meters(Math.abs(change))}).`);
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field === 'entryDate' ? 'date' : e.field.split('.')[0], e.message]));
      setErrors({ ...fieldErrors, form: Object.keys(fieldErrors).length ? '' : (err.message || 'Could not save.') });
      toastErrors(fieldErrors, err.message || 'Could not save.');
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={copy.title}
      size="xl"
      footer={(
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-gray-500">{valid.length ? `${valid.length} ${valid.length === 1 ? 'roll' : 'rolls'} changing` : ''}</span>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button type="submit" form="roll-change-form" variant={isDecrease ? 'danger' : 'primary'} loading={saving} loadingText="Saving…" disabled={!rolls || valid.length === 0}>
              {copy.submit}
            </Button>
          </div>
        </div>
      )}
    >
      <form id="roll-change-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">{fabric.name}</span> <span className="font-mono text-xs text-gray-500">{fabric.code}</span></p>
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
        <p className="text-xs text-gray-500">{copy.help}</p>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {sizes.length > 1 ? (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Filter rolls by size">
              {['all', ...sizes.map(String)].map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSizeFilter(size)}
                  aria-pressed={sizeFilter === size}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    sizeFilter === size ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {size === 'all' ? 'All sizes' : `${formatNumber(Number(size))} m`}
                </button>
              ))}
            </div>
          ) : <span />}
          {!isDecrease && (
            <Switch size="sm" label="Show used-up rolls" checked={showFinished} onChange={(e) => setShowFinished(e.target.checked)} disabled={saving} />
          )}
        </div>

        {loadError ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{loadError}</p>
        ) : !rolls ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : rolls.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-200 px-3 py-6 text-center text-sm text-gray-500">{copy.empty}</p>
        ) : (
          <ul className="max-h-[42vh] space-y-2 overflow-y-auto pr-1" aria-label="Rolls">
            {shown.map((roll) => {
              const style = STATE_STYLE[roll.state];
              const change = changes[roll._id];
              const percent = Math.max(0, Math.min(100, (roll.remainingMeters / roll.rollSize) * 100));
              return (
                <li key={roll._id} className={`rounded-lg border p-3 ${change?.error ? 'border-red-300 bg-red-50/40' : change ? 'border-blue-300 bg-blue-50/40' : 'border-gray-200 bg-white'}`}>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="min-w-[9rem] flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-gray-900">#{roll.rollNumber}</span>
                        <span className="text-sm text-gray-600">{formatNumber(roll.rollSize)} m roll</span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${style.badge}`}>{style.label}</span>
                        {!roll.isOffered && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">Size no longer offered</span>}
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
                          <div className={`h-full rounded-full ${style.bar}`} style={{ width: `${percent}%` }} />
                        </div>
                        <span className="w-24 text-right text-xs tabular-nums text-gray-600">{formatNumber(roll.remainingMeters)} m left</span>
                      </div>
                    </div>
                    <div className="flex items-end gap-2">
                      <div className="w-28">
                        <label htmlFor={`roll-${roll._id}`} className="mb-1 block text-xs font-medium text-gray-600">{copy.inputLabel}</label>
                        <input
                          id={`roll-${roll._id}`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          value={values[roll._id] ?? ''}
                          placeholder={isDecrease ? '0' : formatNumber(roll.remainingMeters)}
                          disabled={saving}
                          aria-invalid={!!change?.error}
                          onChange={(e) => setValue(roll._id, e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                          className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm tabular-nums focus:outline-none focus:ring-2 ${change?.error ? 'border-red-400 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'}`}
                        />
                      </div>
                      {isDecrease && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={saving}
                          onClick={() => setValue(roll._id, values[roll._id] === String(roll.remainingMeters) ? '' : String(roll.remainingMeters))}
                          title="Take the whole roll"
                        >
                          {values[roll._id] === String(roll.remainingMeters) ? 'Clear' : 'All'}
                        </Button>
                      )}
                    </div>
                  </div>
                  {change?.error && <p className="mt-1 text-xs text-red-600">{change.error}</p>}
                  {change?.after !== undefined && (
                    <p className="mt-1 text-xs text-blue-800">
                      {formatNumber(roll.remainingMeters)} m → <span className="font-semibold">{formatNumber(change.after)} m</span>
                      {change.after <= 0 ? ' (used up)' : ''}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {errors.lines && <p className="text-sm text-red-600" role="alert">{errors.lines}</p>}

        <EntryDetailsFields idPrefix={mode} reasons={isDecrease ? reasons : undefined} value={details} onChange={setDetails} errors={errors} disabled={saving} />
        <BeforeAfter before={before} after={after} lowStockThreshold={lowStockThreshold} />
      </form>
    </Modal>
  );
};

export default RollChangeModal;
