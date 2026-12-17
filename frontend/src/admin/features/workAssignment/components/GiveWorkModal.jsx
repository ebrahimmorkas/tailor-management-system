import { useEffect, useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import TextArea from '../../../../components/common/TextArea/TextArea';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import QuantityAllocator, { allocatedRows, allocationErrors, allocatedTotal } from '../../../../components/common/QuantityAllocator';
import { useErrorToast } from '../../../../components/common/Toast';
import { workLocationLabel, WORK_LOCATIONS } from '../../workMaster/constants/workLocation';
import * as api from '../api/workAssignmentApi';
import { PRIORITIES, DEFAULT_PRIORITY, setLabel, dayOf, dateOf, piecesText } from '../constants/workAssignment';

// What a set has for one work: { held, completed, open }.
export const countsFor = (set, workId) => set.works.find((w) => w.workId === workId) || { held: 0, completed: 0, open: 0 };

// Earlier steps of the cloth's flow not done for every piece - a gentle
// note only, never a stop.
const earlierStepsNote = (item, set, workId) => {
  const steps = item.flow?.steps || [];
  const index = steps.findIndex((step) => step.workId === workId);
  if (index <= 0) return '';
  const behind = steps.slice(0, index).filter((step) => countsFor(set, step.workId).completed < set.quantity);
  return behind.length ? `Note: ${behind.map((s) => s.name).join(', ')} is not finished for every piece yet.` : '';
};

/**
 * Give one work of one measurement to one or more workers - the simple way:
 * tick the workers, the pieces left are shared out evenly (change them if
 * needed), optionally a due date, Save. Priority, start date, the given
 * date and instructions sit under "More options". The pieces are with the
 * workers from the moment it is saved.
 *
 * @param {Object} props.data - getOrderWork result (works, limits, today, order)
 * @param {Object} props.item - the cloth ({ clothTypeName, flow })
 * @param {Object} props.set - the measurement set ({ quantity, works, ... })
 * @param {string} [props.workId] - the work to give; empty = pick one here
 * @param {Function} props.onClose
 * @param {(message: string) => void} props.onAssigned
 */
const GiveWorkModal = ({ data, item, set, workId: fixedWorkId = '', onClose, onAssigned }) => {
  const toastErrors = useErrorToast();
  const activeWorks = useMemo(() => data.works.filter((w) => w.status === 'A'), [data.works]);
  const [workId, setWorkId] = useState(fixedWorkId);
  const [workers, setWorkers] = useState({ status: 'idle', list: [], error: '' });
  const [split, setSplit] = useState({});
  const [endDate, setEndDate] = useState(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [priority, setPriority] = useState(DEFAULT_PRIORITY);
  const [startDate, setStartDate] = useState(null);
  const [givenDate, setGivenDate] = useState(data.today);
  const [instructions, setInstructions] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const work = activeWorks.find((w) => w._id === workId) || null;
  const isOut = work?.workLocation === WORK_LOCATIONS.OUT_HOUSE;
  const left = work ? Math.max(set.quantity - countsFor(set, workId).held, 0) : 0;

  useEffect(() => {
    if (!workId) return undefined;
    const controller = new AbortController();
    setWorkers({ status: 'loading', list: [], error: '' });
    setSplit({});
    api.getWorkers(workId, controller.signal)
      .then((result) => {
        const list = result.workers || [];
        setWorkers({ status: 'ready', list, error: '' });
        // Only one person does this work: pick them with every piece.
        if (list.length === 1 && left > 0) setSplit({ [list[0]._id]: String(left) });
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setWorkers({ status: 'error', list: [], error: err.message || 'Could not load workers.' });
      });
    return () => controller.abort();
    // `left` only matters for the first fill; it changes with the work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workId]);

  const workerItems = workers.list.map((w) => ({
    key: w._id,
    label: w.name,
    sublabel: w.openPieces ? `Has ${piecesText(w.openPieces)} now` : 'Free now',
    max: left,
    disabledReason: 'Nothing left to give.',
  }));
  const given = allocatedTotal(split);
  const note = work ? earlierStepsNote(item, set, workId) : '';
  // Works this measurement can still be given (for the picker).
  const workOptions = activeWorks
    .filter((w) => set.quantity - countsFor(set, w._id).held > 0)
    .map((w) => ({ value: w._id, label: `${w.name} · ${workLocationLabel(w.workLocation)}` }));

  const validate = () => {
    const found = {};
    if (!workId) found.workId = 'Pick the work.';
    const rowErrors = allocationErrors(workerItems, split);
    if (Object.keys(rowErrors).length) found.rows = rowErrors;
    else if (allocatedRows(split).length === 0) found.split = 'Tick at least one worker.';
    else if (given > left) found.split = `Only ${piecesText(left)} left to give - you entered ${given}.`;
    const start = dayOf(startDate);
    const end = dayOf(endDate);
    if (start && end && end < start) found.endDate = 'Due date cannot be before the start date.';
    if (givenDate && dayOf(givenDate) > data.today) found.givenDate = 'The given date cannot be in the future.';
    if (instructions.length > data.limits.instructionsMaxLength) found.instructions = `At most ${data.limits.instructionsMaxLength} characters.`;
    return found;
  };

  const submit = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      toastErrors(found);
      return;
    }
    const line = { clothTypeId: set.clothTypeId, subTypeId: set.subTypeId, setKey: set.setKey };
    setSaving(true);
    try {
      const result = await api.assignWork(data.order._id, {
        workId,
        shares: allocatedRows(split).map(({ key, quantity }) => ({ workerId: key, lines: [{ ...line, pieces: quantity }] })),
        priority,
        startDate: dayOf(startDate),
        endDate: dayOf(endDate),
        instructions,
        givenDate: dayOf(givenDate),
      });
      onAssigned(result?.message || 'Work given.');
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field, e.message]));
      setErrors((prev) => ({ ...prev, form: err.message }));
      toastErrors(fieldErrors, err.message || 'Could not give the work.');
    } finally {
      setSaving(false);
    }
  };

  const title = work ? `Give ${work.name}` : 'Give work';
  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={title}
      size="lg"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={submit} loading={saving} loadingText="Saving…" disabled={!work || left === 0}>
            {isOut ? 'Give out' : 'Give'}
          </Button>
        </div>
      )}
    >
      <div className="space-y-5">
        <div className="rounded-lg bg-gray-50 px-3 py-2.5">
          <p className="font-medium text-gray-900">{setLabel({ clothTypeName: item.clothTypeName, subTypeName: set.subTypeName, setNumber: set.setNumber })}</p>
          <p className="text-sm text-gray-600">
            Order <span className="font-mono">{data.order.orderNumber}</span> · {piecesText(set.quantity)}
            {work && <> · <span className="font-semibold text-gray-900">{left} left to give</span></>}
          </p>
        </div>

        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}

        {!fixedWorkId && (
          <Dropdown
            label="Work"
            required
            searchable
            options={workOptions}
            value={workId}
            placeholder={workOptions.length ? 'Pick a work' : 'Every work is given'}
            error={errors.workId}
            onChange={(value) => {
              setWorkId(value || '');
              setErrors({});
            }}
          />
        )}

        {work && (
          <QuantityAllocator
            id="give-workers"
            label={isOut ? 'Who takes it out?' : 'Who does it?'}
            helperText={workers.status === 'ready' && workers.list.length > 1
              ? 'Tick one or more. The pieces are shared out evenly - change the numbers if you like.'
              : ''}
            items={workerItems}
            value={split}
            total={left}
            quantityLabel="Pieces"
            errors={errors.rows || {}}
            error={errors.split || (workers.status === 'error' ? workers.error : '')}
            disabled={saving || workers.status === 'loading'}
            emptyText={workers.status === 'loading'
              ? 'Loading workers…'
              : `Nobody does ${work.name} yet. Give this work to a user in Users first.`}
            onChange={(next) => {
              setSplit(next);
              if (errors.rows || errors.split) setErrors((prev) => ({ ...prev, rows: undefined, split: '' }));
            }}
          />
        )}

        {note && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{note}</p>}

        {work && (
          <DatePicker
            label="Due date (optional)"
            value={endDate || undefined}
            minDate={startDate || dateOf(data.today)}
            clearable
            error={errors.endDate}
            helperText="Shown as late after this day."
            onChange={(date) => {
              setEndDate(date);
              setErrors((prev) => ({ ...prev, endDate: '' }));
            }}
          />
        )}

        {work && (
          <div>
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className="text-sm font-medium text-blue-600 hover:underline focus:outline-none focus:underline"
            >
              {moreOpen ? '− Fewer options' : '+ More options'}
            </button>
            {moreOpen && (
              <div className="mt-3 space-y-4 rounded-lg border border-gray-200 p-3">
                <div>
                  <p className="mb-1 text-sm font-medium text-gray-700">Priority</p>
                  <SegmentedControl ariaLabel="Priority" size="md" options={PRIORITIES} value={priority} onChange={setPriority} />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <DatePicker
                    label={isOut ? 'Given out on' : 'Given on'}
                    value={givenDate || undefined}
                    maxDate={dateOf(data.today)}
                    minDate={dateOf(data.order.orderDate)}
                    error={errors.givenDate}
                    onChange={(date) => setGivenDate(date || data.today)}
                  />
                  <DatePicker
                    label="Start date (optional)"
                    value={startDate || undefined}
                    maxDate={endDate || undefined}
                    clearable
                    onChange={setStartDate}
                  />
                </div>
                <TextArea
                  label="Instructions (optional)"
                  id="give-instructions"
                  value={instructions}
                  rows={2}
                  maxLength={data.limits.instructionsMaxLength}
                  showCharCount
                  placeholder="e.g. Double stitching on the collar"
                  onChange={(e) => setInstructions(e.target.value)}
                />
                {errors.instructions && <p className="-mt-3 text-sm text-red-600">{errors.instructions}</p>}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default GiveWorkModal;
