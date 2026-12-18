import { useEffect, useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import QuantityAllocator, { allocatedRows, allocationErrors, allocatedTotal } from '../../../../components/common/QuantityAllocator';
import { useErrorToast } from '../../../../components/common/Toast';
import { workLocationLabel, WORK_LOCATIONS } from '../../workMaster/constants/workLocation';
import * as api from '../api/workAssignmentApi';
import WorkPlanFields from './WorkPlanFields';
import { DEFAULT_PRIORITY, setLabel, piecesText } from '../constants/workAssignment';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';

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
 * tick the workers and say how many pieces each takes (a ticked worker
 * starts with the pieces still left; numbers already entered never change by
 * themselves). Every worker has their own due date, start date, given date
 * and priority. The pieces are with the workers from the moment it is saved.
 *
 * @param {Object} props.data - getOrderWork result (works, limits, today, order)
 * @param {Object} props.item - the cloth ({ clothTypeName, flow })
 * @param {Object} props.set - the measurement set ({ quantity, works, ... })
 * @param {string} [props.workId] - the work to give; empty = pick one here
 * @param {string} [props.initialWorkId] - picked first, still changeable (when workId is empty)
 * @param {string} [props.fromWorkId] - moving the pieces on from this work (an Out House one's pieces
 *   still out are taken as returned)
 * @param {number} [props.suggestedPieces] - pieces filled in for a single worker (default: all left)
 * @param {React.ReactNode} [props.intro] - shown under the order / measurement box
 * @param {Function} props.onClose
 * @param {(message: string) => void} props.onAssigned
 */
const GiveWorkModal = ({
  data, item, set, workId: fixedWorkId = '', initialWorkId = '', fromWorkId = '', suggestedPieces = 0, intro = null, onClose, onAssigned,
}) => {
  const toastErrors = useErrorToast();
  const activeWorks = useMemo(() => data.works.filter((w) => w.status === 'A'), [data.works]);
  const [workId, setWorkId] = useState(fixedWorkId || initialWorkId);
  const [workers, setWorkers] = useState({ status: 'idle', list: [], error: '' });
  const [split, setSplit] = useState({});
  // workerId -> what was changed from the defaults (planOf).
  const [plans, setPlans] = useState({});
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
    setPlans({});
    api.getWorkers(workId, controller.signal)
      .then((result) => {
        const list = result.workers || [];
        setWorkers({ status: 'ready', list, error: '' });
        // Only one person does this work: pick them with every piece.
        const fill = suggestedPieces > 0 ? Math.min(left, suggestedPieces) : left;
        if (list.length === 1 && fill > 0) setSplit({ [list[0]._id]: String(fill) });
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setWorkers({ status: 'error', list: [], error: err.message || 'Could not load workers.' });
      });
    return () => controller.abort();
    // `left` only matters for the first fill; it changes with the work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workId]);

  const planOf = (workerId) => ({
    priority: DEFAULT_PRIORITY, startDate: null, endDate: null, givenDate: data.today, ...plans[workerId],
  });
  const changePlan = (workerId, patch) => {
    setPlans((prev) => ({ ...prev, [workerId]: { ...prev[workerId], ...patch } }));
    if (errors.plans?.[workerId]) setErrors((prev) => ({ ...prev, plans: { ...prev.plans, [workerId]: undefined } }));
  };

  const workerItems = workers.list.map((w) => ({
    key: w._id,
    label: w.name,
    sublabel: w.openPieces ? `Has ${piecesText(w.openPieces)} now` : 'Free now',
    max: left,
    disabledReason: 'Nothing left to give.',
  }));
  const given = allocatedTotal(split);
  const note = work ? earlierStepsNote(item, set, workId) : '';
  // Works this measurement can still be given (for the picker) - never one
  // its cloth does not need (Types of Clothes).
  const skipped = new Set(item.skippedWorkIds || []);
  const workOptions = activeWorks
    .filter((w) => !skipped.has(w._id) && set.quantity - countsFor(set, w._id).held > 0)
    .map((w) => ({ value: w._id, label: `${w.name} · ${workLocationLabel(w.workLocation)}` }));

  const validate = () => {
    const found = {};
    if (!workId) found.workId = 'Pick the work.';
    const rowErrors = allocationErrors(workerItems, split);
    if (Object.keys(rowErrors).length) found.rows = rowErrors;
    else if (allocatedRows(split).length === 0) found.split = 'Tick at least one worker.';
    else if (given > left) found.split = `Only ${piecesText(left)} left to give - you entered ${given}.`;
    const planErrors = {};
    allocatedRows(split).forEach(({ key }) => {
      const { startDate, endDate, givenDate } = planOf(key);
      const problems = {};
      if (startDate && endDate && endDate < startDate) problems.endDate = 'Due date cannot be before the start date.';
      if (givenDate > data.today) problems.givenDate = 'The given date cannot be in the future.';
      if (Object.keys(problems).length) planErrors[key] = problems;
    });
    if (Object.keys(planErrors).length) found.plans = planErrors;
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
        fromWorkId: fromWorkId || null,
        shares: allocatedRows(split).map(({ key, quantity }) => ({ workerId: key, lines: [{ ...line, pieces: quantity }], ...planOf(key) })),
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
      size="xl"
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
          <OrderCustomerLabel as="p" name={data.order.customer?.name} phone={data.order.customer?.phoneNumber} orderNumber={data.order.orderNumber} />
          <p className="font-medium text-gray-900">{setLabel({ clothTypeName: item.clothTypeName, subTypeName: set.subTypeName, setNumber: set.setNumber })}</p>
          <p className="text-sm text-gray-600">
            {piecesText(set.quantity)}
            {work && <> · <span className="font-semibold text-gray-900">{left} left to give</span></>}
          </p>
        </div>

        {intro}

        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}

        {!fixedWorkId && (
          <Dropdown
            label="Work"
            required
            searchable
            options={workOptions}
            value={workId}
            placeholder={workOptions.length ? 'Pick a work' : 'No work left to give'}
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
              ? 'Tick one or more, then enter how many pieces each one takes.'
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
            renderDetails={(worker) => (
              <WorkPlanFields
                value={planOf(worker.key)}
                errors={errors.plans?.[worker.key]}
                given={{ label: isOut ? 'Given out on' : 'Given on', min: data.order.orderDate, max: data.today }}
                minEndDay={data.today}
                disabled={saving}
                onChange={(patch) => changePlan(worker.key, patch)}
              />
            )}
            onChange={(next) => {
              setSplit(next);
              if (errors.rows || errors.split) setErrors((prev) => ({ ...prev, rows: undefined, split: '' }));
            }}
          />
        )}

        {note && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{note}</p>}

      </div>
    </Modal>
  );
};

export default GiveWorkModal;
