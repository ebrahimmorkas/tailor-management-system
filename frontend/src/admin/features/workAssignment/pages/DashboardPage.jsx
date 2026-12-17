import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import StatCard from '../../../../components/common/StatCard/StatCard';
import Spinner from '../../../../components/common/Spinner/Spinner';
import ProgressBar from '../../../../components/common/ProgressBar/ProgressBar';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { useAuth } from '../../login/hooks/useAuth';
import * as api from '../api/workAssignmentApi';
import useAssignmentActions from '../hooks/useAssignmentActions';
import {
  setLabel, formatDay, daysBetween, piecesText, isOutHouse,
} from '../constants/workAssignment';

const ADMIN = '/admin';

const Panel = ({ title, hint, action, children }) => (
  <section className="flex min-w-0 flex-col rounded-xl border border-gray-200 bg-white">
    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 px-4 py-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        {hint && <p className="text-xs text-gray-500">{hint}</p>}
      </div>
      {action}
    </div>
    <div className="flex-1">{children}</div>
  </section>
);

const Empty = ({ children }) => <p className="px-4 py-6 text-center text-sm text-gray-500">{children}</p>;

const ASSIGNMENTS_URL = `${ADMIN}/work-assignments`;
const WORKER_LIST_LIMIT = 50;

// One worker's open work, loaded when their row is opened, each with a
// one-tap Mark done.
const WorkerWork = ({ workerId, reloadKey, canEdit, onMarkDone, onOpenOrder, onLoaded }) => {
  const [state, setState] = useState({ status: 'loading', list: [], error: '' });
  useEffect(() => {
    const controller = new AbortController();
    api.getAssignments({ workerId, workStatus: 'open', sortBy: 'dueSoon', page: 1, limit: WORKER_LIST_LIMIT }, controller.signal)
      .then((data) => {
        setState({ status: 'ready', list: data.assignments || [], error: '' });
        onLoaded?.(data);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setState({ status: 'error', list: [], error: err.message || 'Could not load the work.' });
      });
    return () => controller.abort();
    // onLoaded is a fresh function each render; reloading on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workerId, reloadKey]);

  if (state.status === 'loading') return <div className="flex justify-center py-4"><Spinner size="sm" /></div>;
  if (state.status === 'error') return <p className="px-4 py-3 text-sm text-red-600">{state.error}</p>;
  if (state.list.length === 0) return <p className="px-4 py-3 text-sm text-gray-500">Nothing with this worker now.</p>;
  return (
    <ul className="divide-y divide-gray-100 bg-gray-50/60">
      {state.list.map((a) => {
        const left = a.pieces - a.completedPieces;
        const out = isOutHouse(a);
        return (
          <li key={a._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 pl-8">
            <button type="button" onClick={() => onOpenOrder(a.orderId)} className="min-w-0 text-left hover:underline focus:outline-none focus:underline">
              <span className="block text-sm text-gray-900">
                <span className="font-medium">{a.workName}</span> · {piecesText(left)} · Order <span className="font-mono">{a.orderNumber}</span>
              </span>
              <span className={`block text-xs ${a.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
                {setLabel(a, true)}
                {a.endDate ? ` · ${a.isOverdue ? 'late, was due' : 'due'} ${formatDay(a.endDate)}` : ''}
              </span>
            </button>
            {canEdit && a.workStatus === 'IN_PROGRESS' && (
              <Button size="xs" variant="success" onClick={() => onMarkDone(a)}>{out ? 'Returned' : 'Mark done'}</Button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

// One order due for delivery: when, and how much of it is ready.
const DueOrderRow = ({ order, today, onOpen }) => {
  const daysLeft = daysBetween(today, order.deliveryDate);
  let when = `in ${daysLeft} days`;
  let tone = 'text-gray-600';
  if (daysLeft < 0) { when = `${-daysLeft} day${daysLeft === -1 ? '' : 's'} late`; tone = 'font-semibold text-red-600'; }
  else if (daysLeft === 0) { when = 'today'; tone = 'font-semibold text-amber-700'; }
  else if (daysLeft === 1) when = 'tomorrow';
  const ready = order.readyQuantity >= order.totalQuantity;
  return (
    <li>
      <button type="button" onClick={() => onOpen(order._id)} className="block w-full px-4 py-3 text-left hover:bg-gray-50 focus:bg-gray-50 focus:outline-none">
        <div className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-sm text-gray-900">
              <span className="font-mono font-medium">{order.orderNumber}</span>{order.customerName ? ` · ${order.customerName}` : ''}
            </span>
            <span className={`block text-xs ${tone}`}>Deliver {when} · {formatDay(order.deliveryDate)}</span>
          </span>
          {ready && <Badge size="sm" variant="green">Ready</Badge>}
        </div>
        <ProgressBar
          className="mt-2"
          value={order.readyQuantity}
          max={order.totalQuantity}
          size="sm"
          color={ready ? 'green' : daysLeft < 0 ? 'red' : 'blue'}
          showLabel
          label={`${order.readyQuantity} of ${order.totalQuantity} ready`}
        />
      </button>
    </li>
  );
};

// The shop's work at a glance - for users who can see Work Assignment:
// four big numbers, the workers (open one to mark work done), and the
// orders due soon.
const WorkDashboard = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const access = useModuleAccess('WORK_ASSIGNMENT');
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [openWorker, setOpenWorker] = useState('');
  const [limits, setLimits] = useState({});
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const work = useAssignmentActions({
    can: access.can,
    today: state.data?.today,
    limits,
    onChanged: reload,
    onMessage: toast.success,
  });

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: prev.data ? 'refreshing' : 'loading' }));
    api.getDashboard(controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: err.message || 'Could not load the dashboard.' });
      });
    return () => controller.abort();
  }, [reloadKey]);

  if (state.status === 'loading') return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  if (state.status === 'error') {
    return <EmptyState title="Could not load the dashboard" description={state.error} action={<Button onClick={reload}>Try again</Button>} />;
  }

  const { data } = state;
  const c = data.cards;
  const openOrderWork = (orderId) => navigate(`${ADMIN}/orders/${encodeURIComponent(orderId)}/work`);

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={reload} loading={state.status === 'refreshing'}>Refresh</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Work to give"
          value={c.ordersToGive}
          hint={c.ordersToGive === 1 ? 'order has no work given' : 'orders have no work given'}
          tone={c.ordersToGive ? 'amber' : 'gray'}
          onClick={() => navigate(`${ADMIN}/orders?workStage=PENDING`)}
        />
        <StatCard
          label="With workers"
          value={c.piecesWithWorkers}
          hint="pieces being worked on"
          tone="blue"
          onClick={() => navigate(`${ASSIGNMENTS_URL}?workStatus=open`)}
        />
        <StatCard
          label="Late"
          value={c.lateWorks}
          hint="works past their due date"
          tone={c.lateWorks ? 'red' : 'gray'}
          onClick={() => navigate(`${ASSIGNMENTS_URL}?overdue=1&sortBy=dueSoon`)}
        />
        <StatCard
          label="Ready to deliver"
          value={c.readyOrders}
          hint="orders ready for the customer"
          tone={c.readyOrders ? 'green' : 'gray'}
          onClick={() => navigate(`${ADMIN}/orders?workStage=READY`)}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Workers" hint="Tap a worker to see their work and mark it done.">
          {data.workers.length === 0 ? <Empty>No worker has work right now.</Empty> : (
            <ul className="divide-y divide-gray-100">
              {data.workers.map((w) => {
                const isOpenRow = openWorker === w._id;
                return (
                  <li key={w._id}>
                    <button
                      type="button"
                      onClick={() => setOpenWorker(isOpenRow ? '' : w._id)}
                      aria-expanded={isOpenRow}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
                    >
                      <span className="min-w-0">
                        <span className="block font-medium text-gray-900">
                          <span className="mr-1 text-gray-400" aria-hidden="true">{isOpenRow ? '▾' : '▸'}</span>
                          {w.workerName}
                        </span>
                        <span className="block text-xs text-gray-500">
                          {w.works} work{w.works === 1 ? '' : 's'}
                          {w.late > 0 && <span className="font-semibold text-red-600"> · {w.late} late</span>}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-lg font-semibold tabular-nums text-gray-900">{w.pieces}</span>
                        <span className="block text-xs text-gray-500">pcs</span>
                      </span>
                    </button>
                    {isOpenRow && (
                      <WorkerWork
                        workerId={w._id}
                        reloadKey={reloadKey}
                        canEdit={access.can('edit')}
                        onMarkDone={(a) => work.openAction('receive', a)}
                        onOpenOrder={openOrderWork}
                        onLoaded={(result) => setLimits(result.limits || {})}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Orders to deliver" hint={`Late, and due in the next ${data.dueDays} days.`}>
          {data.dueOrders.length === 0 ? (
            <Empty>No orders due. Add a delivery date when taking an order to see it here.</Empty>
          ) : (
            <ul className="divide-y divide-gray-100">
              {data.dueOrders.map((o) => <DueOrderRow key={o._id} order={o} today={data.today} onOpen={openOrderWork} />)}
            </ul>
          )}
        </Panel>
      </div>
      {work.dialogs}
    </div>
  );
};

// A staff user's own summary (My Work).
const MyWorkSummary = () => {
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api.getMyWork({ view: 'open', page: 1, limit: 1 }, controller.signal)
      .then((data) => setSummary(data.summary))
      .catch((err) => {
        if (err?.name !== 'AbortError') setError(err.message || 'Could not load your work.');
      });
    return () => controller.abort();
  }, []);
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!summary) return <div className="flex justify-center py-8"><Spinner /></div>;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="My work - not started" value={summary.assigned} onClick={() => navigate(`${ADMIN}/my-work`)} />
        <StatCard label="My work - in progress" value={summary.inProgress} tone="blue" onClick={() => navigate(`${ADMIN}/my-work`)} />
        <StatCard label="My pieces left" value={summary.piecesLeft} tone={summary.piecesLeft ? 'amber' : 'gray'} onClick={() => navigate(`${ADMIN}/my-work`)} />
      </div>
    </div>
  );
};

/**
 * Dashboard (/admin/dashboard): the shop's work for users who can see Work
 * Assignment; otherwise the user's own work (My Work); otherwise a welcome.
 */
const DashboardPage = () => {
  const { user } = useAuth();
  const workAccess = useModuleAccess('WORK_ASSIGNMENT');
  const myWorkAccess = useModuleAccess('MY_WORK');
  const canSeeWork = workAccess.can('view');
  const canSeeMine = myWorkAccess.isAvailable;
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Dashboard</h1>
        {user?.name && <p className="text-sm text-gray-500">Welcome, {user.name}.</p>}
      </div>
      {canSeeMine && !canSeeWork && <MyWorkSummary />}
      {canSeeWork && <WorkDashboard />}
      {!canSeeWork && !canSeeMine && (
        <EmptyState title="Nothing to show yet" description="Use the menu to open the sections you have access to." />
      )}
    </div>
  );
};

export default DashboardPage;
