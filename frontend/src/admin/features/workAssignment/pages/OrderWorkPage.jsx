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
import AssignWorkModal from '../components/AssignWorkModal';
import DeliverOrderModal from '../components/DeliverOrderModal';
import useAssignmentActions from '../hooks/useAssignmentActions';
import {
  STATUS_BADGE, PRIORITY_BADGE, statusLabel, priorityLabel, stageOf, setLabel, formatDay, piecesText, isOutHouse, lineKeyOf,
} from '../constants/workAssignment';

const NO_FLOW = '__none__';

// The works shown as columns for a cloth: its flow's steps in order, then
// any other work given on its sets.
const columnsOf = (item) => {
  const columns = (item.flow?.steps || []).map((step) => ({ workId: step.workId, name: step.name, inFlow: true }));
  const seen = new Set(columns.map((c) => c.workId));
  item.sets.forEach((set) => set.works.forEach((w) => {
    if (!seen.has(w.workId)) {
      seen.add(w.workId);
      columns.push({ workId: w.workId, name: w.workName, inFlow: false });
    }
  }));
  return columns;
};

// One cell: done / quantity, and what is still with workers.
const WorkCell = ({ set, workId, onAssign }) => {
  const counts = set.works.find((w) => w.workId === workId) || { held: 0, completed: 0, open: 0 };
  const done = counts.completed >= set.quantity;
  const notGiven = set.quantity - counts.held;
  let tone = 'bg-gray-50 text-gray-500 border-gray-200';
  if (done) tone = 'bg-green-50 text-green-800 border-green-200';
  else if (counts.held > 0) tone = 'bg-blue-50 text-blue-800 border-blue-200';
  const content = (
    <>
      <span className="block text-sm font-semibold tabular-nums">{counts.completed}/{set.quantity}</span>
      <span className="block text-[11px] leading-tight">
        {done ? 'Done' : [counts.open ? `${counts.open} with worker` : '', notGiven > 0 ? `${notGiven} to give` : ''].filter(Boolean).join(' · ')}
      </span>
    </>
  );
  const className = `w-full min-w-[92px] rounded-lg border px-2 py-1.5 text-center ${tone}`;
  if (onAssign && notGiven > 0) {
    return (
      <button type="button" onClick={onAssign} className={`${className} hover:ring-2 hover:ring-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500`} title="Give these pieces">
        {content}
      </button>
    );
  }
  return <div className={className}>{content}</div>;
};

// One cloth: its flow (changeable) and the sets x works grid.
const ClothWorkCard = ({ item, flows, canChangeFlow, onChangeFlow, onAssign, flowBusy }) => {
  const columns = columnsOf(item);
  const flowOptions = [{ value: NO_FLOW, label: 'No flow (any work, any order)' }, ...flows.map((f) => ({ value: f._id, label: f.isDefault ? `${f.name} (default)` : f.name }))];
  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-gray-900">{item.clothTypeName}</h2>
          {item.flow ? (
            <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-gray-600">
              <span className="font-medium text-gray-700">{item.flow.name}:</span>
              {item.flow.steps.map((step, i) => (
                <span key={step.workId} className="inline-flex items-center gap-1">
                  {i > 0 && <span className="text-gray-400" aria-hidden="true">→</span>}
                  <span className="rounded bg-gray-100 px-1.5 py-0.5">{step.name}</span>
                </span>
              ))}
            </p>
          ) : (
            <p className="mt-1 text-xs text-gray-500">No flow - works can be given in any order.</p>
          )}
        </div>
        {canChangeFlow && (
          <div className="w-full sm:w-64">
            <Dropdown
              size="sm"
              label="Flow"
              options={flowOptions}
              value={item.flow?.flowId || NO_FLOW}
              disabled={flowBusy}
              onChange={(value) => onChangeFlow(item, value === NO_FLOW ? null : value)}
            />
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500">
              <th className="sticky left-0 z-10 bg-white px-4 py-2 font-medium">Measurement</th>
              {columns.map((c) => (
                <th key={c.workId} className="px-2 py-2 text-center font-medium">
                  {c.name}
                  {!c.inFlow && item.flow && <span className="block text-[10px] font-normal text-amber-600">outside flow</span>}
                </th>
              ))}
              <th className="px-2 py-2 text-center font-medium">Ready</th>
              <th className="px-4 py-2 text-center font-medium">Delivered</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {item.sets.map((set) => (
              <tr key={set.setKey}>
                <td className="sticky left-0 z-10 bg-white px-4 py-2 align-top">
                  <p className="font-medium text-gray-900">{[set.subTypeName, `Measurement ${set.setNumber}`].filter(Boolean).join(' › ')}</p>
                  <p className="text-xs text-gray-500">Qty {set.quantity}{set.description ? ` · ${set.description}` : ''}</p>
                </td>
                {columns.map((c) => (
                  <td key={c.workId} className="px-2 py-2 align-top">
                    <WorkCell set={set} workId={c.workId} onAssign={onAssign ? () => onAssign(c.workId, [lineKeyOf(set)]) : null} />
                  </td>
                ))}
                <td className="px-2 py-2 text-center align-top">
                  <span className={`text-sm font-semibold tabular-nums ${set.readyPieces >= set.quantity ? 'text-green-700' : 'text-gray-700'}`}>
                    {set.readyPieces}/{set.quantity}
                  </span>
                </td>
                <td className="px-4 py-2 text-center align-top">
                  <span className="text-sm tabular-nums text-gray-700">{set.deliveredPieces}/{set.quantity}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {columns.length === 0 && (
        <p className="border-t border-gray-100 px-4 py-3 text-sm text-gray-500">No work given yet{onAssign ? ' - use “Give work” to start.' : '.'}</p>
      )}
    </section>
  );
};

/**
 * The work of one order (/admin/orders/<id>/work): per cloth its flow and a
 * grid of measurements x works (done / with workers / to give - a click on a
 * cell gives those pieces), every assignment with its actions, and the
 * deliveries to the customer.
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
          <h1 className="text-xl font-semibold text-gray-900">
            Work · Order <span className="font-mono">{order.orderNumber}</span>
          </h1>
          <p className="text-sm text-gray-500">
            {[order.customer.name, order.customer.phoneNumber, `Ordered ${formatDay(order.orderDate)}`].filter(Boolean).join(' · ')}
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Badge variant={stage.badge} dot>{stage.label}</Badge>
            {!orderActive && <Badge variant="gray">Order inactive</Badge>}
            {state.status === 'refreshing' && <Spinner size="sm" />}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <div className="flex flex-wrap gap-2">
            {canEdit && !deliveredAll && (
              <Button variant="outline" onClick={() => setDelivering(true)} disabled={!orderActive}>Deliver</Button>
            )}
            {canCreate && (
              <Button
                onClick={() => setAssigning({ workId: '', lineKeys: [] })}
                disabled={!orderActive}
                title={!orderActive ? 'Activate the order to give work' : undefined}
              >
                Give work
              </Button>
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

      {data.items.map((item) => (
        <ClothWorkCard
          key={item.clothTypeId}
          item={item}
          flows={data.flows}
          canChangeFlow={canEdit && orderActive}
          flowBusy={busy}
          onChangeFlow={changeFlow}
          onAssign={canCreate && orderActive ? (workId, lineKeys) => setAssigning({ workId, lineKeys }) : null}
        />
      ))}

      <section className="rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
          <h2 className="text-base font-semibold text-gray-900">Work given</h2>
          {cancelledCount > 0 && (
            <button type="button" className="text-sm text-blue-600 hover:underline" onClick={() => setShowCancelled((v) => !v)}>
              {showCancelled ? 'Hide' : 'Show'} {cancelledCount} cancelled
            </button>
          )}
        </div>
        <Table
          columns={columns}
          data={assignments}
          keyField="_id"
          actions={work.actions}
          renderMobileCard={mobileCard}
          emptyComponent={<EmptyState size="sm" title="No work given yet" description={canCreate ? 'Click a cell above, or “Give work”.' : ''} />}
          caption="Work given on this order"
        />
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
        <AssignWorkModal
          data={data}
          initialWorkId={assigning.workId}
          initialLineKeys={assigning.lineKeys}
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
