import { useEffect, useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import TextArea from '../../../../components/common/TextArea/TextArea';
import Switch from '../../../../components/common/Switch/Switch';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import ConfirmDialog from '../../../../components/common/ConfirmDialog/ConfirmDialog';
import QuantityAllocator, { allocatedRows, allocationErrors } from '../../../../components/common/QuantityAllocator';
import { useErrorToast } from '../../../../components/common/Toast';
import { workLocationLabel, WORK_LOCATIONS } from '../../workMaster/constants/workLocation';
import * as api from '../api/workAssignmentApi';
import { PRIORITIES, DEFAULT_PRIORITY, setLabel, dayOf, dateOf, piecesText, lineKeyOf } from '../constants/workAssignment';

// What a set has for one work: { held, completed, open }.
const countsFor = (set, workId) => set.works.find((w) => w.workId === workId) || { held: 0, completed: 0, open: 0 };

// The works before `workId` in the cloth's flow that are not done for every
// piece - shown as a hint (the server warns again before saving).
const flowHint = (item, set, workId) => {
  const steps = item.flow?.steps || [];
  const index = steps.findIndex((step) => step.workId === workId);
  if (index <= 0) return '';
  const behind = steps.slice(0, index)
    .map((step) => ({ name: step.name, done: countsFor(set, step.workId).completed }))
    .filter((step) => step.done < set.quantity);
  return behind.length ? `Before this: ${behind.map((s) => `${s.name} ${s.done}/${set.quantity}`).join(', ')}` : '';
};

/**
 * Give some pieces of an order to one worker for one work: pick the work,
 * a worker who does it (least busy first), the measurements and how many
 * pieces of each, priority, start / end dates and instructions - and
 * optionally hand them over now. When the cloth's flow has works before this
 * one that are not done, the server asks first and the user can go ahead.
 *
 * @param {Object} props.data - getOrderWork result (items, works, limits, today, order)
 * @param {string} [props.initialWorkId]
 * @param {string[]} [props.initialLineKeys] - measurements to pre-pick (all their pieces left)
 * @param {Function} props.onClose
 * @param {(message: string) => void} props.onAssigned
 */
const AssignWorkModal = ({ data, initialWorkId = '', initialLineKeys = [], onClose, onAssigned }) => {
  const toastErrors = useErrorToast();
  const activeWorks = useMemo(() => data.works.filter((w) => w.status === 'A'), [data.works]);
  const [workId, setWorkId] = useState(activeWorks.some((w) => w._id === initialWorkId) ? initialWorkId : '');
  const [workers, setWorkers] = useState({ status: 'idle', list: [], error: '' });
  const [workerId, setWorkerId] = useState('');
  const [picks, setPicks] = useState({});
  const [priority, setPriority] = useState(DEFAULT_PRIORITY);
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [instructions, setInstructions] = useState('');
  const [handOver, setHandOver] = useState(false);
  const [givenDate, setGivenDate] = useState(data.today);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  // Server warnings that the work comes later in the flow: [{ message }].
  const [outOfOrder, setOutOfOrder] = useState(null);

  const work = activeWorks.find((w) => w._id === workId) || null;
  const isOut = work?.workLocation === WORK_LOCATIONS.OUT_HOUSE;

  useEffect(() => {
    if (!workId) return undefined;
    const controller = new AbortController();
    setWorkers({ status: 'loading', list: [], error: '' });
    setWorkerId('');
    api.getWorkers(workId, controller.signal)
      .then((result) => {
        setWorkers({ status: 'ready', list: result.workers || [], error: '' });
        if (result.workers?.length === 1) setWorkerId(result.workers[0]._id);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setWorkers({ status: 'error', list: [], error: err.message || 'Could not load workers.' });
      });
    return () => controller.abort();
  }, [workId]);

  // Every set of the order with what is left to give for the chosen work.
  const allocatorItems = useMemo(() => data.items.flatMap((item) => item.sets.map((set) => {
    const counts = workId ? countsFor(set, workId) : { held: 0 };
    const left = workId ? set.quantity - counts.held : 0;
    const hint = workId ? flowHint(item, set, workId) : '';
    return {
      key: lineKeyOf(set),
      set,
      group: item.clothTypeName,
      label: setLabel({ clothTypeName: '', subTypeName: set.subTypeName, setNumber: set.setNumber }) || `Measurement ${set.setNumber}`,
      sublabel: [
        `Qty ${set.quantity}`,
        counts.held ? `${counts.held} already given for ${work?.name}` : '',
        hint,
      ].filter(Boolean).join(' · '),
      max: Math.max(left, 0),
      disabledReason: workId ? `Every piece is already given for ${work?.name}.` : 'Pick a work first.',
    };
  })), [data.items, workId, work]);

  // Pre-pick the asked measurements once a work is chosen.
  useEffect(() => {
    if (!workId || initialLineKeys.length === 0) return;
    setPicks((prev) => {
      if (Object.keys(prev).length) return prev;
      const next = {};
      allocatorItems.forEach((item) => {
        if (initialLineKeys.includes(item.key) && item.max > 0) next[item.key] = String(item.max);
      });
      return next;
    });
  }, [workId, allocatorItems, initialLineKeys]);

  const workOptions = activeWorks.map((w) => ({ value: w._id, label: `${w.name} · ${workLocationLabel(w.workLocation)}` }));
  const workerOptions = workers.list.map((w) => ({
    value: w._id,
    label: w.openPieces ? `${w.name} — holding ${piecesText(w.openPieces)}` : `${w.name} — free`,
  }));

  const validate = () => {
    const found = {};
    if (!workId) found.workId = 'Pick the work.';
    if (!workerId) found.workerId = 'Pick the worker.';
    const rowErrors = allocationErrors(allocatorItems, picks);
    if (Object.keys(rowErrors).length) found.rows = rowErrors;
    else if (allocatedRows(picks).length === 0) found.lines = 'Pick at least one measurement and its pieces.';
    const start = dayOf(startDate);
    const end = dayOf(endDate);
    if (start && end && end < start) found.endDate = 'End date cannot be before the start date.';
    if (handOver && givenDate && dayOf(givenDate) > data.today) found.givenDate = 'The given date cannot be in the future.';
    if (instructions.length > data.limits.instructionsMaxLength) found.instructions = `At most ${data.limits.instructionsMaxLength} characters.`;
    return found;
  };

  const submit = async (confirmOutOfOrder = false) => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      toastErrors(found);
      return;
    }
    const byKey = new Map(allocatorItems.map((item) => [item.key, item.set]));
    const lines = allocatedRows(picks).map(({ key, quantity }) => {
      const set = byKey.get(key);
      return { clothTypeId: set.clothTypeId, subTypeId: set.subTypeId, setKey: set.setKey, pieces: quantity };
    });
    setSaving(true);
    try {
      const result = await api.assignWork(data.order._id, {
        workId,
        workerId,
        lines,
        priority,
        startDate: dayOf(startDate),
        endDate: dayOf(endDate),
        instructions,
        handOver,
        givenDate: dayOf(givenDate),
        confirmOutOfOrder,
      });
      setOutOfOrder(null);
      onAssigned(result?.message || 'Work given.');
    } catch (err) {
      const warnings = (err.errors || []).filter((e) => e.field === 'outOfOrder');
      if (err.statusCode === 409 && warnings.length) {
        setOutOfOrder({ message: err.message, warnings });
      } else {
        const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field, e.message]));
        setErrors((prev) => ({ ...prev, ...fieldErrors, form: err.message }));
        toastErrors(fieldErrors, err.message || 'Could not give the work.');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        isOpen
        onClose={saving ? undefined : onClose}
        title={`Give work · Order ${data.order.orderNumber}`}
        size="xl"
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button onClick={() => submit(false)} loading={saving} loadingText="Giving…">
              {handOver ? (isOut ? 'Give out now' : 'Hand over now') : 'Give work'}
            </Button>
          </div>
        )}
      >
        <div className="space-y-5">
          {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Dropdown
              label="Work"
              required
              searchable
              options={workOptions}
              value={workId}
              placeholder={workOptions.length ? 'Pick a work' : 'No active works'}
              error={errors.workId}
              onChange={(value) => {
                setWorkId(value || '');
                setPicks({});
                setErrors((prev) => ({ ...prev, workId: '', rows: undefined, lines: '' }));
              }}
            />
            <Dropdown
              label="Worker"
              required
              searchable
              options={workerOptions}
              value={workerId}
              disabled={!workId || workers.status === 'loading'}
              placeholder={
                !workId ? 'Pick the work first'
                  : workers.status === 'loading' ? 'Loading workers…'
                    : workerOptions.length ? 'Pick a worker' : 'Nobody does this work'
              }
              error={errors.workerId || (workers.status === 'error' ? workers.error : '')}
              helperText={workers.status === 'ready' && workerOptions.length === 0
                ? 'Give this work to a staff user in Users first.'
                : 'Only active staff who do this work. Least busy first.'}
              onChange={(value) => {
                setWorkerId(value || '');
                setErrors((prev) => ({ ...prev, workerId: '' }));
              }}
            />
          </div>

          <QuantityAllocator
            id="assign-pieces"
            label="Measurements and pieces"
            helperText={work ? `How many pieces of each measurement go to this worker for ${work.name}.` : 'Pick the work to see what is left to give.'}
            items={allocatorItems}
            value={picks}
            quantityLabel="Pieces"
            errors={errors.rows || {}}
            error={errors.lines}
            disabled={saving || !workId}
            onChange={(next) => {
              setPicks(next);
              if (errors.rows || errors.lines) setErrors((prev) => ({ ...prev, rows: undefined, lines: '' }));
            }}
          />

          <div>
            <p className="mb-1 text-sm font-medium text-gray-700">Priority</p>
            <SegmentedControl ariaLabel="Priority" size="md" options={PRIORITIES} value={priority} onChange={setPriority} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <DatePicker
              label="Start date (optional)"
              value={startDate || undefined}
              maxDate={endDate || undefined}
              clearable
              onChange={setStartDate}
            />
            <DatePicker
              label="End date (optional)"
              value={endDate || undefined}
              minDate={startDate || undefined}
              clearable
              error={errors.endDate}
              helperText="The day it must be done by - shown as overdue after it."
              onChange={(date) => {
                setEndDate(date);
                setErrors((prev) => ({ ...prev, endDate: '' }));
              }}
            />
          </div>

          <TextArea
            label="Instructions (optional)"
            id="assign-instructions"
            value={instructions}
            rows={3}
            maxLength={data.limits.instructionsMaxLength}
            showCharCount
            placeholder="e.g. Double stitching on the collar"
            onChange={(e) => setInstructions(e.target.value)}
          />
          {errors.instructions && <p className="-mt-3 text-sm text-red-600">{errors.instructions}</p>}

          <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-3 space-y-3">
            <Switch
              id="assign-hand-over"
              label={isOut ? 'Given out now' : 'Handed over now'}
              description={isOut
                ? 'The pieces leave the shop with the worker today (or on the date below).'
                : 'The worker has the pieces and starts now. Leave off to only plan it.'}
              checked={handOver}
              onChange={(e) => setHandOver(e.target.checked)}
            />
            {handOver && (
              <DatePicker
                label={isOut ? 'Given out on' : 'Handed over on'}
                value={givenDate || undefined}
                maxDate={dateOf(data.today)}
                minDate={dateOf(data.order.orderDate)}
                error={errors.givenDate}
                onChange={(date) => setGivenDate(date || data.today)}
              />
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!outOfOrder}
        title="Out of flow order"
        message={outOfOrder?.message}
        confirmLabel="Give anyway"
        variant="warning"
        size="md"
        loading={saving}
        onConfirm={() => submit(true)}
        onCancel={() => setOutOfOrder(null)}
      >
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-700">
          {(outOfOrder?.warnings || []).map((w) => <li key={w.message}>{w.message}</li>)}
        </ul>
      </ConfirmDialog>
    </>
  );
};

export default AssignWorkModal;
