import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Card from '../../../../components/common/Card/Card';
import StatCard from '../../../../components/common/StatCard/StatCard';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import * as api from '../api/workAssignmentApi';
import useMyWorkActions from '../hooks/useMyWorkActions';
import MyWorkCard from './MyWorkCard';
import { setLabel, formatDay, daysBetween, piecesText } from '../constants/workAssignment';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';

const SOON_DAYS = 7;
const GROUPS = [
  { key: 'late', title: 'Late - do these first', tone: 'text-red-700' },
  { key: 'today', title: 'Finish today', tone: 'text-amber-700' },
  { key: 'soon', title: `Next ${SOON_DAYS} days`, tone: 'text-gray-900' },
  { key: 'later', title: 'Later', tone: 'text-gray-900' },
  { key: 'undated', title: 'No finish date', tone: 'text-gray-900' },
];

const groupOf = (assignment, today) => {
  if (!assignment.endDate) return 'undated';
  const days = daysBetween(today, assignment.endDate);
  if (days < 0) return 'late';
  if (days === 0) return 'today';
  return days <= SOON_DAYS ? 'soon' : 'later';
};

/**
 * The signed-in user's own dashboard: every work given to them (in house and
 * out house) by when it must be finished, what they have finished, and the
 * works they do.
 */
const MyDashboard = () => {
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const { data } = state;
  const actions = useMyWorkActions({ limits: data?.limits, onChanged: reload });

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: prev.data ? 'refreshing' : 'loading' }));
    api.getMyDashboard(controller.signal)
      .then((result) => setState({ status: 'ready', data: result, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: err.message || 'Could not load your work.' });
      });
    return () => controller.abort();
  }, [reloadKey]);

  const groups = useMemo(() => {
    if (!data) return [];
    const byKey = new Map(GROUPS.map((group) => [group.key, []]));
    data.work.forEach((assignment) => byKey.get(groupOf(assignment, data.today)).push(assignment));
    return GROUPS.map((group) => ({ ...group, list: byKey.get(group.key) })).filter((group) => group.list.length > 0);
  }, [data]);

  if (state.status === 'loading') return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  if (!data) {
    return <EmptyState title="Could not load your work" description={state.error} action={<Button onClick={reload}>Try again</Button>} />;
  }

  const c = data.cards;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {data.workNames.length > 0 && <span className="text-sm text-gray-500">Your work:</span>}
          {data.workNames.map((name) => <Badge key={name} variant="blue">{name}</Badge>)}
        </div>
        <Button size="sm" variant="ghost" onClick={reload} loading={state.status === 'refreshing'} loadingText="Refreshing…">Refresh</Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Pieces left" value={c.piecesLeft} hint={`in ${c.works} work${c.works === 1 ? '' : 's'}`} tone="blue" />
        <StatCard label="Late" value={c.late} hint="past the finish date" tone={c.late ? 'red' : 'gray'} />
        <StatCard label="Finish today" value={c.dueToday} hint="due today" tone={c.dueToday ? 'amber' : 'gray'} />
        <StatCard label="Done today" value={c.doneToday} hint="pieces" tone={c.doneToday ? 'green' : 'gray'} />
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <div className="min-w-0 space-y-5 lg:col-span-2">
          {groups.length === 0 && (
            <Card variant="outlined" padding="sm">
              <EmptyState size="sm" title="Nothing to do right now" description="Work given to you will show here." />
            </Card>
          )}
          {groups.map((group) => (
            <section key={group.key}>
              <h2 className={`mb-2 text-base font-semibold ${group.tone}`}>
                {group.title} <span className="font-normal text-gray-500">({group.list.length})</span>
              </h2>
              <ul className="space-y-3">
                {group.list.map((assignment) => <MyWorkCard key={assignment._id} today={data.today} {...actions.cardProps(assignment)} />)}
              </ul>
            </section>
          ))}
          {data.totalWork > data.work.length && (
            <p className="text-center text-sm text-gray-500">Showing the first {data.work.length} of {data.totalWork} works. The rest show as you finish these.</p>
          )}
        </div>

        <div className="min-w-0 space-y-5">
          <Card variant="outlined" padding="sm" title="Pieces you finished">
            <dl className="divide-y divide-gray-100">
              {[['Today', c.doneToday], ['Last 7 days', c.doneWeek], ['This month', c.doneMonth]].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between py-2">
                  <dt className="text-sm text-gray-600">{label}</dt>
                  <dd className="text-lg font-semibold tabular-nums text-gray-900">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card
            variant="outlined"
            padding="sm"
            title="Recently finished"
            headerActions={data.recentDone.length > 0 && <Button size="xs" variant="ghost" onClick={() => navigate('/admin/my-work')}>My Work</Button>}
          >
            {data.recentDone.length === 0 ? <p className="py-2 text-sm text-gray-500">Work you finish will show here.</p> : (
              <ul className="divide-y divide-gray-100">
                {data.recentDone.map((a) => (
                  <li key={a._id}>
                    <button type="button" onClick={() => actions.openDetails(a)} className="block w-full py-2 text-left hover:bg-gray-50 focus:bg-gray-50 focus:outline-none">
                      <OrderCustomerLabel layout="stacked" name={a.customerName} phone={a.customerPhone} orderNumber={a.orderNumber} />
                      <span className="block text-xs text-gray-500"><span className="font-medium text-gray-700">{a.workName}</span> · {piecesText(a.pieces)} · {setLabel(a, true)} · {formatDay(a.completedDate)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      {actions.dialogs}
    </div>
  );
};

export default MyDashboard;
