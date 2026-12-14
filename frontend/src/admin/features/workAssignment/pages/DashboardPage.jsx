import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import StatCard from '../../../../components/common/StatCard/StatCard';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { useAuth } from '../../login/hooks/useAuth';
import { workLocationLabel } from '../../workMaster/constants/workLocation';
import * as api from '../api/workAssignmentApi';
import {
  ORDER_STAGES, PRIORITY_BADGE, priorityLabel, setLabel, formatDay, daysBetween, piecesText,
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

const LinkButton = ({ onClick, children }) => (
  <button type="button" onClick={onClick} className="text-sm font-medium text-blue-600 hover:underline focus:outline-none focus:underline">{children}</button>
);

const Empty = ({ children }) => <p className="px-4 py-6 text-center text-sm text-gray-500">{children}</p>;

// Ranked rows with one bar each (pieces with workers now), scaled to the
// largest row. One series - the numbers are printed, the bar is the shape.
const LoadList = ({ rows, nameOf, metaOf, onOpen }) => {
  const most = Math.max(1, ...rows.map((r) => r.inHandPieces + r.notGivenPieces));
  return (
    <ul className="divide-y divide-gray-100">
      {rows.map((row) => {
        const total = row.inHandPieces + row.notGivenPieces;
        return (
          <li key={row._id}>
            <button
              type="button"
              onClick={() => onOpen(row)}
              className="group block w-full px-4 py-2.5 text-left hover:bg-gray-50 focus:bg-gray-50 focus:outline-none"
              title={`${nameOf(row)}: ${row.inHandPieces} with workers, ${row.notGivenPieces} not handed over${row.overdue ? `, ${row.overdue} overdue` : ''}`}
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0 truncate text-sm font-medium text-gray-900 group-hover:text-blue-700">{nameOf(row)}</span>
                <span className="shrink-0 text-sm tabular-nums text-gray-900">{row.inHandPieces} <span className="text-xs text-gray-500">in hand</span></span>
              </div>
              <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                <span className="h-full rounded-full bg-blue-600" style={{ width: `${(row.inHandPieces / most) * 100}%` }} />
                {row.notGivenPieces > 0 && (
                  <span className="ml-0.5 h-full rounded-full bg-blue-200" style={{ width: `${(row.notGivenPieces / most) * 100}%` }} />
                )}
              </div>
              <p className="mt-1 text-xs text-gray-500">
                {[metaOf?.(row), row.notGivenPieces ? `${row.notGivenPieces} not handed over` : '', total === 0 ? 'Nothing open' : '']
                  .filter(Boolean).join(' · ')}
                {row.overdue > 0 && <span className="font-semibold text-red-600"> · {row.overdue} overdue</span>}
              </p>
            </button>
          </li>
        );
      })}
    </ul>
  );
};

const Legend = () => (
  <span className="flex items-center gap-3 text-xs text-gray-500">
    <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-full bg-blue-600" aria-hidden="true" />With worker</span>
    <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-full bg-blue-200" aria-hidden="true" />Not handed over</span>
  </span>
);

const WorkRow = ({ row, today, onOpen, showDue = true }) => {
  const late = row.endDate && today ? daysBetween(row.endDate, today) : 0;
  return (
    <li>
      <button type="button" onClick={() => onOpen(row)} className="block w-full px-4 py-2.5 text-left hover:bg-gray-50 focus:bg-gray-50 focus:outline-none">
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 text-sm text-gray-900">
            <span className="font-medium">{row.workerName}</span> · {row.workName}
          </p>
          <span className="shrink-0 text-sm tabular-nums text-gray-900">{piecesText(row.piecesLeft)}</span>
        </div>
        <p className="text-xs text-gray-500">
          Order <span className="font-mono">{row.orderNumber}</span> · {setLabel(row, true)}
          {row.givenDate && ` · since ${formatDay(row.givenDate)}`}
        </p>
        {showDue && row.endDate && (
          <p className={`text-xs ${row.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
            {row.isOverdue ? `${late} day(s) late · due ${formatDay(row.endDate)}` : `Due ${formatDay(row.endDate)}`}
            {row.priority !== 'NORMAL' && <Badge size="sm" variant={PRIORITY_BADGE[row.priority]} className="ml-2">{priorityLabel(row.priority)}</Badge>}
          </p>
        )}
      </button>
    </li>
  );
};

const OrderRow = ({ order, onOpen, note }) => (
  <li>
    <button type="button" onClick={() => onOpen(order)} className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-gray-50 focus:bg-gray-50 focus:outline-none">
      <span className="min-w-0">
        <span className="block text-sm text-gray-900"><span className="font-mono font-medium">{order.orderNumber}</span>{order.customerName ? ` · ${order.customerName}` : ''}</span>
        <span className="block text-xs text-gray-500">Ordered {formatDay(order.orderDate)}</span>
      </span>
      <span className="shrink-0 text-xs text-gray-600">{note(order)}</span>
    </button>
  </li>
);

// The shop's work at a glance - for users who can see Work Assignment.
const WorkDashboard = () => {
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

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
  const t = data.totals;
  const assignmentsUrl = (params = {}) => `${ADMIN}/work-assignments?${new URLSearchParams(params).toString()}`;
  const openOrderWork = (row) => navigate(`${ADMIN}/orders/${encodeURIComponent(row.orderId || row._id)}/work`);
  const ordersByStage = (stage) => navigate(`${ADMIN}/orders?workStage=${stage}`);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-500">Where your clothes are right now.</p>
        <Button size="sm" variant="ghost" onClick={reload} loading={state.status === 'refreshing'}>Refresh</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="With workers" value={t.inHandPieces} hint="pieces being worked on" tone="blue" onClick={() => navigate(assignmentsUrl({ workStatus: 'IN_PROGRESS' }))} />
        <StatCard label="Out of the shop" value={t.outHousePieces} hint="pieces with out-house workers" tone={t.outHousePieces ? 'amber' : 'gray'} onClick={() => navigate(assignmentsUrl({ workStatus: 'IN_PROGRESS', workLocation: 'OUT_HOUSE' }))} />
        <StatCard label="Overdue" value={t.overdue} hint="works past their end date" tone={t.overdue ? 'red' : 'gray'} onClick={() => navigate(assignmentsUrl({ overdue: '1', sortBy: 'dueSoon' }))} />
        <StatCard label="Done this week" value={t.doneThisWeek} hint="works completed" tone="green" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {ORDER_STAGES.map((stage) => (
          <StatCard
            key={stage.value}
            label={`Orders · ${stage.label}`}
            value={data.stageCounts[stage.value] ?? 0}
            onClick={() => ordersByStage(stage.value)}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel
          title="Out of the shop"
          hint="Who to collect from - longest out first."
          action={data.outHouse.length > 0 && <LinkButton onClick={() => navigate(assignmentsUrl({ workStatus: 'IN_PROGRESS', workLocation: 'OUT_HOUSE', sortBy: 'oldest' }))}>See all</LinkButton>}
        >
          {data.outHouse.length === 0 ? <Empty>Nothing is with out-house workers.</Empty> : (
            <ul className="divide-y divide-gray-100">
              {data.outHouse.map((row) => <WorkRow key={row._id} row={row} today={data.today} onOpen={openOrderWork} />)}
            </ul>
          )}
        </Panel>

        <Panel
          title="Overdue"
          hint="Past their end date and not done."
          action={data.overdue.length > 0 && <LinkButton onClick={() => navigate(assignmentsUrl({ overdue: '1', sortBy: 'dueSoon' }))}>See all</LinkButton>}
        >
          {data.overdue.length === 0 ? <Empty>Nothing is overdue.</Empty> : (
            <ul className="divide-y divide-gray-100">
              {data.overdue.map((row) => <WorkRow key={row._id} row={row} today={data.today} onOpen={openOrderWork} />)}
            </ul>
          )}
        </Panel>

        <Panel title="Workers" hint="Pieces each worker has now. Busiest first." action={data.byWorker.length > 0 && <Legend />}>
          {data.byWorker.length === 0 ? <Empty>No open work.</Empty> : (
            <LoadList
              rows={data.byWorker}
              nameOf={(r) => r.workerName}
              metaOf={(r) => (r.outHousePieces ? `${r.outHousePieces} out of the shop` : '')}
              onOpen={(r) => navigate(assignmentsUrl({ workerId: r._id }))}
            />
          )}
        </Panel>

        <Panel title="Works" hint="Pieces in each work now." action={data.byWork.length > 0 && <Legend />}>
          {data.byWork.length === 0 ? <Empty>No open work.</Empty> : (
            <LoadList
              rows={data.byWork}
              nameOf={(r) => r.workName}
              metaOf={(r) => workLocationLabel(r.workLocation)}
              onOpen={(r) => navigate(assignmentsUrl({ workId: r._id }))}
            />
          )}
        </Panel>

        <Panel title="Urgent & high priority" hint="Not late yet - keep an eye on them.">
          {data.urgent.length === 0 ? <Empty>No urgent or high-priority work.</Empty> : (
            <ul className="divide-y divide-gray-100">
              {data.urgent.map((row) => <WorkRow key={row._id} row={row} today={data.today} onOpen={openOrderWork} />)}
            </ul>
          )}
        </Panel>

        <Panel
          title="Ready to deliver"
          hint="All work done - waiting for the customer."
          action={data.readyOrders.length > 0 && <LinkButton onClick={() => ordersByStage('READY')}>See all</LinkButton>}
        >
          {data.readyOrders.length === 0 ? <Empty>No orders are ready.</Empty> : (
            <ul className="divide-y divide-gray-100">
              {data.readyOrders.map((o) => (
                <OrderRow key={o._id} order={o} onOpen={openOrderWork} note={(order) => `${order.deliveredQuantity}/${order.totalQuantity} delivered`} />
              ))}
            </ul>
          )}
        </Panel>

        <Panel
          title="Work not given yet"
          hint="Orders waiting for their first work - oldest first."
          action={data.pendingOrders.length > 0 && <LinkButton onClick={() => ordersByStage('PENDING')}>See all</LinkButton>}
        >
          {data.pendingOrders.length === 0 ? <Empty>Every order has work given.</Empty> : (
            <ul className="divide-y divide-gray-100">
              {data.pendingOrders.map((o) => (
                <OrderRow key={o._id} order={o} onOpen={openOrderWork} note={(order) => piecesText(order.totalQuantity)} />
              ))}
            </ul>
          )}
        </Panel>
      </div>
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
