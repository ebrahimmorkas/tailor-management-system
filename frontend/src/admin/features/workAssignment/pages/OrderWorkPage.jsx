import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import ProgressBar from '../../../../components/common/ProgressBar/ProgressBar';
import ConfirmDialog from '../../../../components/common/ConfirmDialog/ConfirmDialog';
import Table from '../../../../components/common/tables/table';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { WORK_LOCATION_BADGE, workLocationLabel } from '../../workMaster/constants/workLocation';
import * as api from '../api/workAssignmentApi';
import GiveWorkModal from '../components/GiveWorkModal';
import DeliverOrderModal from '../components/DeliverOrderModal';
import useAssignmentActions from '../hooks/useAssignmentActions';
import {
  STATUS_BADGE, PRIORITY_BADGE, statusLabel, priorityLabel, stageOf, setLabel, formatDay, piecesText, isOutHouse, isOpen, lineKeyOf, daysBetween,
} from '../constants/workAssignment';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';

const NO_FLOW = '__none__';

// The works shown as steps for a cloth: its flow's steps in order, then any
// other work given on its sets.
const stepsOf = (item) => {
  const steps = (item.flow?.steps || []).map((step) => ({ workId: step.workId, name: step.name, inFlow: true }));
  const seen = new Set(steps.map((c) => c.workId));
  item.sets.forEach((set) => set.works.forEach((w) => {
    if (!seen.has(w.workId)) {
      seen.add(w.workId);
      steps.push({ workId: w.workId, name: w.workName, inFlow: false });
    }
  }));
  return steps;
};

const holderKey = (lineKey, workId) => `${lineKey}#${workId}`;

const CheckIcon = () => (
  <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
    <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-8 8a1 1 0 01-1.4 0l-4-4a1 1 0 111.4-1.4L8 12.6l7.3-7.3a1 1 0 011.4 0z" clipRule="evenodd" />
  </svg>
);

// Who has pieces of this step now, each with one button to finish it.
const HolderChip = ({ assignment, onDone, onHandOver, onOpen }) => {
  const out = isOutHouse(assignment);
  const left = assignment.pieces - assignment.completedPieces;
  const notHandedOver = assignment.workStatus === 'ASSIGNED';
  return (
    <li className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-2.5 py-1.5 text-sm ${assignment.isOverdue ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'}`}>
      <button type="button" onClick={() => onOpen(assignment)} className="min-w-0 text-left hover:underline focus:outline-none focus:underline">
        <span className="font-medium text-gray-900">{assignment.workerName}</span>
        <span className="text-gray-600"> · {piecesText(left)}{out ? ' out' : ''}</span>
        {assignment.endDate && (
          <span className={assignment.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}>
            {assignment.isOverdue ? ' · late' : ` · due ${formatDay(assignment.endDate)}`}
          </span>
        )}
        {notHandedOver && <span className="text-amber-700"> · not handed over</span>}
      </button>
      {notHandedOver && onHandOver && (
        <Button size="xs" variant="secondary" onClick={() => onHandOver(assignment)}>Hand over</Button>
      )}
      {!notHandedOver && onDone && (
        <Button size="xs" variant="success" onClick={() => onDone(assignment)}>{out ? 'Returned' : 'Mark done'}</Button>
      )}
    </li>
  );
};

// One step of a measurement: its state, who has it, and a Give button.
const StepRow = ({ index, step, set, holders, onGive, onDone, onHandOver, onOpen }) => {
  const counts = set.works.find((w) => w.workId === step.workId) || { held: 0, completed: 0, open: 0 };
  const done = counts.completed >= set.quantity;
  const notGiven = set.quantity - counts.held;
  const busy = counts.open > 0;
  let circle = 'bg-gray-100 text-gray-500 ring-gray-200';
  if (done) circle = 'bg-green-600 text-white ring-green-600';
  else if (busy || counts.completed > 0) circle = 'bg-blue-50 text-blue-700 ring-blue-300';
  const status = done ? 'Done' : [
    counts.completed ? `${counts.completed} done` : '',
    counts.open ? `${counts.open} with workers` : '',
    notGiven > 0 ? `${notGiven} not given` : '',
  ].filter(Boolean).join(' · ');
  return (
    <li className="flex gap-3 py-3">
      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1 ${circle}`}>
        {done ? <CheckIcon /> : index + 1}
      </span>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-medium text-gray-900">
              {step.name}
              {!step.inFlow && <span className="ml-2 text-xs font-normal text-gray-500">(extra)</span>}
            </p>
            <p className={`text-sm ${done ? 'text-green-700' : 'text-gray-600'}`}>{status}</p>
          </div>
          {onGive && notGiven > 0 && (
            <Button size="sm" onClick={onGive}>Give {notGiven === set.quantity ? '' : notGiven}</Button>
          )}
        </div>
        {holders.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {holders.map((a) => <HolderChip key={a._id} assignment={a} onDone={onDone} onHandOver={onHandOver} onOpen={onOpen} />)}
          </ul>
        )}
      </div>
    </li>
  );
};

// One cloth: its steps (changeable) and, per measurement, the checklist.
const ClothChecklist = ({ item, flows, holdersOf, canChangeFlow, onChangeFlow, flowBusy, onGive, onDone, onHandOver, onOpen }) => {
  const [editingFlow, setEditingFlow] = useState(false);
  const steps = stepsOf(item);
  const flowOptions = [{ value: NO_FLOW, label: 'No fixed steps' }, ...flows.map((f) => ({ value: f._id, label: f.isDefault ? `${f.name} (default)` : f.name }))];
  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-col gap-2 border-b border-gray-100 p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-gray-900">{item.clothTypeName}</h2>
          <p className="text-sm text-gray-500">
            {item.flow ? `Steps: ${item.flow.steps.map((s) => s.name).join(' → ')}` : 'No fixed steps - give any work.'}
          </p>
        </div>
        {canChangeFlow && !editingFlow && (
          <button type="button" onClick={() => setEditingFlow(true)} className="self-start text-sm font-medium text-blue-600 hover:underline">
            Change steps
          </button>
        )}
        {canChangeFlow && editingFlow && (
          <div className="flex w-full items-end gap-2 sm:w-72">
            <div className="flex-1">
              <Dropdown
                size="sm"
                label="Steps (flow)"
                options={flowOptions}
                value={item.flow?.flowId || NO_FLOW}
                disabled={flowBusy}
                onChange={(value) => {
                  onChangeFlow(item, value === NO_FLOW ? null : value);
                  setEditingFlow(false);
                }}
              />
            </div>
            <Button size="sm" variant="ghost" onClick={() => setEditingFlow(false)}>Close</Button>
          </div>
        )}
      </div>

      <div className="divide-y divide-gray-100">
        {item.sets.map((set) => {
          const lineKey = lineKeyOf(set);
          return (
            <div key={set.setKey} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900">{[set.subTypeName, `Measurement ${set.setNumber}`].filter(Boolean).join(' · ')}</p>
                  <p className="text-sm text-gray-500">{piecesText(set.quantity)}{set.description ? ` · ${set.description}` : ''}</p>
                </div>
                <div className="w-40">
                  <ProgressBar
                    value={set.readyPieces}
                    max={set.quantity}
                    size="sm"
                    color={set.readyPieces >= set.quantity ? 'green' : 'blue'}
                    showLabel
                    label={`${set.readyPieces}/${set.quantity} ready`}
                  />
                </div>
              </div>
              {steps.length > 0 ? (
                <ol className="mt-1 divide-y divide-gray-50">
                  {steps.map((step, i) => (
                    <StepRow
                      key={step.workId}
                      index={i}
                      step={step}
                      set={set}
                      holders={holdersOf(holderKey(lineKey, step.workId))}
                      onGive={onGive ? () => onGive(item, set, step.workId) : null}
                      onDone={onDone}
                      onHandOver={onHandOver}
                      onOpen={onOpen}
                    />
                  ))}
                </ol>
              ) : (
                <p className="mt-3 text-sm text-gray-500">No work given yet.</p>
              )}
              {onGive && (
                <button type="button" onClick={() => onGive(item, set, '')} className="mt-2 text-sm font-medium text-blue-600 hover:underline">
                  + Give {steps.length ? 'another' : 'a'} work
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

/**
 * The work of one order (/admin/orders/<id>/work), as a checklist: per cloth
 * and measurement, each step (work) with what is done, who has it (one tap
 * to mark it done) and a Give button; then every assignment (folded away)
 * and the deliveries to the customer.
 *
 * @param {string} props.orderId - encoded order id
 * @param {string} props.basePath - the Orders page URL
 */
const OrderWorkPage = ({ orderId, basePath }) => {
  const access = useModuleAccess('WORK_ASSIGNMENT');
  const toast = useToast();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [assigning, setAssigning] = useState(null);
  const [delivering, setDelivering] = useState(false);
  const [undoDelivery, setUndoDelivery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showCancelled, setShowCancelled] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: prev.data ? 'refreshing' : 'loading' }));
    api.getOrderWork(orderId, controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: err.message || 'Could not load the order work.' });
      });
    return () => controller.abort();
  }, [orderId, reloadKey]);

  const data = state.data;
  const canCreate = access.can('create');
  const canEdit = access.can('edit');
  const orderActive = data?.order.status === 'A';
  const work = useAssignmentActions({
    can: access.can,
    today: data?.today,
    limits: data?.limits || {},
    onChanged: reload,
    onMessage: toast.success,
  });

  const assignments = useMemo(
    () => (data?.assignments || []).filter((a) => showCancelled || a.workStatus !== 'CANCELLED').slice().reverse(),
    [data, showCancelled],
  );
  const cancelledCount = (data?.assignments || []).filter((a) => a.workStatus === 'CANCELLED').length;
  // Open assignments by measurement + work, for the checklist.
  const holders = useMemo(() => {
    const map = new Map();
    (data?.assignments || []).filter(isOpen).forEach((a) => {
      const key = holderKey(lineKeyOf(a), a.workId);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(a);
    });
    return map;
  }, [data]);
  const holdersOf = useCallback((key) => holders.get(key) || [], [holders]);

  const changeFlow = async (item, flowId) => {
    setBusy(true);
    try {
      const result = await api.setItemFlow(orderId, item.clothTypeId, flowId);
      toast.success(result?.message || 'Flow changed.');
      reload();
    } catch (err) {
      toast.error(err.message || 'Could not change the flow.');
    } finally {
      setBusy(false);
    }
  };

  const confirmUndoDelivery = async () => {
    setBusy(true);
    try {
      const result = await api.undoLastDelivery(orderId);
      toast.success(result?.message || 'Delivery undone.');
      setUndoDelivery(false);
      reload();
    } catch (err) {
      toast.error(err.message || 'Could not undo the delivery.');
    } finally {
      setBusy(false);
    }
  };

  if (state.status === 'loading') return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  if (state.status === 'error') {
    return (
      <EmptyState
        className="max-w-6xl mx-auto p-6"
        title="Could not load the order's work"
        description={state.error}
        action={(
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={() => navigate(basePath)}>Back to orders</Button>
            <Button onClick={reload}>Try again</Button>
          </div>
        )}
      />
    );
  }

  const { order } = data;
  const stage = stageOf(order.workStage);
  const deliveredAll = order.deliveredQuantity >= order.totalQuantity;
  const deliveryLate = !!order.deliveryDate && daysBetween(order.deliveryDate, data.today) > 0;

  const columns = [
    {
      key: 'set',
      label: 'Measurement',
      render: (a) => (
        <div className="min-w-0">
          <p className="font-medium text-gray-900">{setLabel(a)}</p>
          {a.instructions && <p className="truncate text-xs text-amber-700" title={a.instructions}>{a.instructions}</p>}
        </div>
      ),
    },
    {
      key: 'work',
      label: 'Work',
      render: (a) => (
        <div>
          <p className="text-gray-900">{a.workName}</p>
          <Badge size="sm" variant={WORK_LOCATION_BADGE[a.workLocation]}>{workLocationLabel(a.workLocation)}</Badge>
        </div>
      ),
    },
    { key: 'workerName', label: 'Worker', render: (a) => a.workerName },
    {
      key: 'pieces',
      label: 'Pieces',
      align: 'right',
      render: (a) => <span className="tabular-nums">{a.completedPieces}/{a.pieces}</span>,
    },
    {
      key: 'dates',
      label: 'Given / due',
      render: (a) => (
        <div className="text-xs">
          <p>{formatDay(a.givenDate)}</p>
          <p className={a.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}>Due {formatDay(a.endDate)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (a) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant={STATUS_BADGE[a.workStatus]} dot>{statusLabel(a)}</Badge>
          {a.priority !== 'NORMAL' && <Badge variant={PRIORITY_BADGE[a.priority]}>{priorityLabel(a.priority)}</Badge>}
        </div>
      ),
    },
  ];

  const mobileCard = (a) => (
    <div className="space-y-1">
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-gray-900">{setLabel(a)}</p>
        <Badge variant={STATUS_BADGE[a.workStatus]} dot>{statusLabel(a)}</Badge>
      </div>
      <p className="text-sm text-gray-700">{a.workName} → {a.workerName} · {a.completedPieces}/{a.pieces} {isOutHouse(a) ? 'returned' : 'done'}</p>
      <p className={`text-xs ${a.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
        Given {formatDay(a.givenDate)} · Due {formatDay(a.endDate)} · {priorityLabel(a.priority)}
      </p>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <button type="button" onClick={() => navigate(`${basePath}/${encodeURIComponent(orderId)}`)} className="text-sm text-blue-600 hover:underline">
            ← Order details
          </button>
          <OrderCustomerLabel
            as="h1"
            layout="stacked"
            size="lg"
            name={order.customer.name}
            phone={order.customer.phoneNumber}
            orderNumber={order.orderNumber}
          />
          <p className="text-sm text-gray-500">Work · Ordered {formatDay(order.orderDate)}</p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Badge variant={stage.badge} dot>{stage.label}</Badge>
            {order.deliveryDate && !deliveredAll && (
              <Badge variant={deliveryLate ? 'red' : 'gray'}>
                {deliveryLate ? `Delivery late · was ${formatDay(order.deliveryDate)}` : `Deliver by ${formatDay(order.deliveryDate)}`}
              </Badge>
            )}
            {!orderActive && <Badge variant="gray">Order inactive</Badge>}
            {state.status === 'refreshing' && <Spinner size="sm" />}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="flex flex-wrap gap-2">
            {canEdit && !deliveredAll && (
              <Button variant="outline" onClick={() => setDelivering(true)} disabled={!orderActive}>Deliver</Button>
            )}
          </div>
          <div className="w-full sm:w-64">
            <ProgressBar
              value={order.deliveredQuantity}
              max={order.totalQuantity}
              color={deliveredAll ? 'green' : 'blue'}
              size="sm"
              showLabel
              label={`${order.deliveredQuantity} of ${order.totalQuantity} delivered`}
            />
          </div>
        </div>
      </div>

      {data.works.filter((w) => w.status === 'A').length === 0 && canCreate && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          You have no active works. Add works in Work Master and give them to staff in Users to start giving work.
        </p>
      )}

      {!orderActive && canCreate && (
        <p className="rounded-lg bg-gray-50 px-4 py-2 text-sm text-gray-700">This order is inactive. Make it active to give work.</p>
      )}

      {data.items.map((item) => (
        <ClothChecklist
          key={item.clothTypeId}
          item={item}
          flows={data.flows}
          holdersOf={holdersOf}
          canChangeFlow={canEdit && orderActive}
          flowBusy={busy}
          onChangeFlow={changeFlow}
          onGive={canCreate && orderActive ? (giveItem, set, workId) => setAssigning({ item: giveItem, set, workId }) : null}
          onDone={canEdit ? (a) => work.openAction('receive', a) : null}
          onHandOver={canEdit ? (a) => work.openAction('give', a) : null}
          onOpen={work.openDetails}
        />
      ))}

      <section className="rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            aria-expanded={showAll}
            className="text-base font-semibold text-gray-900 hover:text-blue-700 focus:outline-none focus:underline"
          >
            {showAll ? '▾' : '▸'} All work given ({assignments.length})
          </button>
          {showAll && cancelledCount > 0 && (
            <button type="button" className="text-sm text-blue-600 hover:underline" onClick={() => setShowCancelled((v) => !v)}>
              {showCancelled ? 'Hide' : 'Show'} {cancelledCount} cancelled
            </button>
          )}
        </div>
        {showAll && (
          <div className="border-t border-gray-100">
            <p className="px-4 pt-3 text-xs text-gray-500">Change, move to another worker or cancel work here.</p>
            <Table
              columns={columns}
              data={assignments}
              keyField="_id"
              actions={work.actions}
              renderMobileCard={mobileCard}
              emptyComponent={<EmptyState size="sm" title="No work given yet" description={canCreate ? 'Use the Give buttons above.' : ''} />}
              caption="Work given on this order"
            />
          </div>
        )}
      </section>

      <section className="rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
          <h2 className="text-base font-semibold text-gray-900">Deliveries</h2>
          {canEdit && data.deliveries.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setUndoDelivery(true)}>Undo last</Button>
          )}
        </div>
        {data.deliveries.length === 0 ? (
          <p className="px-4 py-4 text-sm text-gray-500">Nothing handed to the customer yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {data.deliveries.map((d, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <li key={i} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span className="font-medium text-gray-900">{piecesText(d.pieces)} · {formatDay(d.date)}</span>
                <span className="text-gray-500">{[d.note, d.recordedByName].filter(Boolean).join(' · ')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {assigning && (
        <GiveWorkModal
          data={data}
          item={assigning.item}
          set={assigning.set}
          workId={assigning.workId}
          onClose={() => setAssigning(null)}
          onAssigned={(message) => {
            toast.success(message);
            setAssigning(null);
            reload();
          }}
        />
      )}
      {delivering && (
        <DeliverOrderModal
          data={data}
          onClose={() => setDelivering(false)}
          onDelivered={(message) => {
            toast.success(message);
            setDelivering(false);
            reload();
          }}
        />
      )}
      <ConfirmDialog
        isOpen={undoDelivery}
        title="Undo last delivery"
        message={data.deliveries[0] ? `Take back the delivery of ${piecesText(data.deliveries[0].pieces)} on ${formatDay(data.deliveries[0].date)}?` : ''}
        confirmLabel="Undo"
        variant="danger"
        loading={busy}
        onConfirm={confirmUndoDelivery}
        onCancel={() => setUndoDelivery(false)}
      />
      {work.dialogs}
    </div>
  );
};

export default OrderWorkPage;
