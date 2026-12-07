import { useEffect, useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Spinner from '../../../../components/common/Spinner/Spinner';
import Checkbox from '../../../../components/common/Checkbox/Checkbox';
import { formatNumber, decimalTextToNumber } from '../../../../utils/number';
import { sanitizeMeters } from '../orderFabrics';

const EPSILON = 1e-6;
const round2 = (value) => Math.round(value * 100) / 100;

// Open (already cut) rolls first, least left first - so leftovers get used
// up - then full rolls, smallest size first.
const byCuttingOrder = (a, b) => {
  const aOpen = a.remainingMeters < a.rollSize;
  const bOpen = b.remainingMeters < b.rollSize;
  if (aOpen !== bOpen) return aOpen ? -1 : 1;
  if (aOpen) return a.remainingMeters - b.remainingMeters || a.rollNumber - b.rollNumber;
  return a.rollSize - b.rollSize || a.rollNumber - b.rollNumber;
};

/**
 * Picks the rolls one fabric row is cut from, and how many meters from each
 * (e.g. 8 m needed: 4 m from roll #1 + 4 m from roll #2). Ticking a roll
 * fills in what is still needed (or all it has); "Pick for me" fills from
 * the open rolls first. What other rows of this order already take from a
 * roll is not available here. The picked meters must add up to exactly what
 * the row needs.
 *
 * @param {Object} props.fabric - { _id, name, code }
 * @param {number} props.neededMeters - pieces x meters for one piece
 * @param {Array<{ rollId, rollNumber, rollSize, meters: string }>} props.value
 * @param {() => Promise<Array<{ _id, rollNumber, rollSize, remainingMeters }>>} props.loadRolls
 * @param {Map<string, number>} props.usedElsewhere - rollId -> meters other rows take
 * @param {(rolls) => void} props.onSave
 * @param {Function} props.onClose
 * @param {number} props.maxRolls
 */
const RollPickerModal = ({ fabric, neededMeters, value, loadRolls, usedElsewhere, onSave, onClose, maxRolls }) => {
  const [rolls, setRolls] = useState(null);
  const [loadError, setLoadError] = useState('');
  // rollId -> typed meters (a ticked roll).
  const [picks, setPicks] = useState(() => new Map(value.map((roll) => [roll.rollId, roll.meters])));

  useEffect(() => {
    let active = true;
    loadRolls()
      .then((list) => { if (active) setRolls([...list].sort(byCuttingOrder)); })
      .catch((err) => { if (active) setLoadError(err?.message || 'Could not load the rolls.'); });
    return () => { active = false; };
  }, [loadRolls]);

  const freeOf = (roll) => Math.max(round2(roll.remainingMeters - (usedElsewhere.get(roll._id) || 0)), 0);

  const picked = useMemo(
    () => round2([...picks.values()].reduce((sum, text) => sum + (decimalTextToNumber(text, 2) || 0), 0)),
    [picks]
  );
  const stillNeeded = Math.max(round2(neededMeters - picked), 0);

  const errorOf = (roll) => {
    const text = picks.get(roll._id);
    if (text === undefined) return '';
    const meters = decimalTextToNumber(text, 2);
    if (!meters) return 'Enter the meters (more than 0).';
    if (meters - freeOf(roll) > EPSILON) return `Only ${formatNumber(freeOf(roll))} m free.`;
    return '';
  };

  const toggle = (roll, checked) => {
    setPicks((prev) => {
      const next = new Map(prev);
      if (!checked) next.delete(roll._id);
      else {
        const fill = Math.min(freeOf(roll), Math.max(round2(neededMeters - picked), 0));
        next.set(roll._id, fill > 0 ? String(fill) : '');
      }
      return next;
    });
  };

  const autoPick = () => {
    const next = new Map();
    let left = neededMeters;
    for (const roll of rolls || []) {
      if (left <= EPSILON || next.size >= maxRolls) break;
      const take = round2(Math.min(freeOf(roll), left));
      if (take <= 0) continue;
      next.set(roll._id, String(take));
      left = round2(left - take);
    }
    setPicks(next);
  };

  const shownRolls = rolls || [];
  const hasErrors = shownRolls.some((roll) => errorOf(roll));
  const exact = Math.abs(picked - neededMeters) <= EPSILON;
  const totalFree = round2(shownRolls.reduce((sum, roll) => sum + freeOf(roll), 0));
  const canSave = !!rolls && !hasErrors && exact && picks.size > 0 && picks.size <= maxRolls;

  const handleSave = () => {
    const rollById = new Map(shownRolls.map((roll) => [roll._id, roll]));
    onSave([...picks.entries()].map(([rollId, meters]) => {
      const roll = rollById.get(rollId);
      return { rollId, rollNumber: roll.rollNumber, rollSize: roll.rollSize, meters: String(decimalTextToNumber(meters, 2)) };
    }).sort((a, b) => a.rollNumber - b.rollNumber));
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      title={`Rolls for ${fabric.name}`}
      footer={(
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className={`text-sm font-medium tabular-nums ${exact ? 'text-green-700' : 'text-amber-700'}`} aria-live="polite">
            Picked {formatNumber(picked)} of {formatNumber(neededMeters)} m
            {!exact && picked < neededMeters ? ` · ${formatNumber(stillNeeded)} m to go` : ''}
            {!exact && picked > neededMeters ? ` · ${formatNumber(round2(picked - neededMeters))} m too much` : ''}
          </span>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={handleSave} disabled={!canSave}>Use these rolls</Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-600">
            <span className="font-mono text-xs text-gray-500">{fabric.code}</span> · needs <span className="font-semibold text-gray-900">{formatNumber(neededMeters)} m</span>.
            Tick rolls to cut from - pieces can be joined from several rolls.
          </p>
          <Button variant="outline" size="sm" onClick={autoPick} disabled={!rolls || rolls.length === 0}>Pick for me</Button>
        </div>

        {loadError ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{loadError}</p>
        ) : !rolls ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : rolls.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-200 px-3 py-6 text-center text-sm text-gray-500">
            This fabric has no rolls in stock. Add stock in Fabric Stock first.
          </p>
        ) : (
          <>
            {totalFree + EPSILON < neededMeters && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                Only {formatNumber(totalFree)} m of this fabric is free - not enough for {formatNumber(neededMeters)} m.
              </p>
            )}
            <ul className="max-h-[50vh] space-y-2 overflow-y-auto pr-1" aria-label="Rolls">
              {rolls.map((roll) => {
                const free = freeOf(roll);
                const taken = usedElsewhere.get(roll._id) || 0;
                const isPicked = picks.has(roll._id);
                const error = errorOf(roll);
                const percent = Math.max(0, Math.min(100, (roll.remainingMeters / roll.rollSize) * 100));
                return (
                  <li key={roll._id} className={`rounded-lg border p-3 ${error ? 'border-red-300 bg-red-50/40' : isPicked ? 'border-blue-300 bg-blue-50/40' : 'border-gray-200'}`}>
                    <div className="flex flex-wrap items-center gap-3">
                      <Checkbox
                        id={`roll-pick-${roll._id}`}
                        checked={isPicked}
                        disabled={!isPicked && free <= 0}
                        onChange={(e) => toggle(roll, e.target.checked)}
                        label={`#${roll.rollNumber}`}
                      />
                      <div className="min-w-[8rem] flex-1">
                        <p className="text-sm text-gray-700">
                          {formatNumber(roll.rollSize)} m roll · {formatNumber(roll.remainingMeters)} m left
                          {roll.remainingMeters < roll.rollSize && <span className="ml-1 rounded-full bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-700">Open</span>}
                        </p>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
                          <div className="h-full rounded-full bg-green-500" style={{ width: `${percent}%` }} />
                        </div>
                        {taken > 0 && <p className="mt-1 text-xs text-amber-700">{formatNumber(taken)} m already taken by another fabric row of this order · {formatNumber(free)} m free</p>}
                      </div>
                      <div className="w-28">
                        <label htmlFor={`roll-meters-${roll._id}`} className="mb-1 block text-xs font-medium text-gray-600">Cut (m)</label>
                        <input
                          id={`roll-meters-${roll._id}`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          disabled={!isPicked}
                          value={picks.get(roll._id) ?? ''}
                          aria-invalid={!!error}
                          onChange={(e) => {
                            const text = sanitizeMeters(e.target.value);
                            setPicks((prev) => new Map(prev).set(roll._id, text));
                          }}
                          className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm tabular-nums focus:outline-none focus:ring-2 disabled:bg-gray-50 ${error ? 'border-red-400 focus:ring-red-500' : 'border-gray-300 focus:ring-blue-500'}`}
                        />
                      </div>
                    </div>
                    {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
                  </li>
                );
              })}
            </ul>
            {picks.size > maxRolls && <p className="text-sm text-red-600">At most {maxRolls} rolls for one fabric row.</p>}
          </>
        )}
      </div>
    </Modal>
  );
};

export default RollPickerModal;
