import { useCallback, useEffect, useState } from 'react';
import Button from '../../../../components/common/Buttons/Button';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import StatCard from '../../../../components/common/StatCard/StatCard';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import * as api from '../api/workAssignmentApi';
import MyWorkCard from '../components/MyWorkCard';
import useMyWorkActions from '../hooks/useMyWorkActions';

const VIEWS = [
  { value: 'open', label: 'To do' },
  { value: 'done', label: 'Done' },
];
const PAGE_SIZE = 20;

/**
 * My Work (/admin/my-work): the signed-in user's own IN-HOUSE work - what to
 * do next (most important and earliest due first), start it, mark pieces
 * done. Out-house work is recorded by the shop on Work Assignment.
 */
const MyWorkPage = () => {
  const [view, setView] = useState('open');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: prev.data ? 'refreshing' : 'loading' }));
    api.getMyWork({ view, page, limit: PAGE_SIZE }, controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: err.message || 'Could not load your work.' });
      });
    return () => controller.abort();
  }, [view, page, reloadKey]);

  const data = state.data;
  const summary = data?.summary;
  const actions = useMyWorkActions({ limits: data?.limits, onChanged: reload });
  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">My Work</h1>
        <p className="text-sm text-gray-500">The in-house work given to you. Start it when you pick it up, and mark pieces done as you finish them.</p>
      </div>

      {summary && (
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="Not started" value={summary.assigned} />
          <StatCard label="In progress" value={summary.inProgress} tone="blue" />
          <StatCard label="Pieces left" value={summary.piecesLeft} tone={summary.piecesLeft ? 'amber' : 'gray'} />
        </div>
      )}

      <SegmentedControl
        ariaLabel="Show"
        size="md"
        options={VIEWS}
        value={view}
        onChange={(v) => {
          setView(v);
          setPage(1);
        }}
      />

      {state.status === 'loading' && <div className="flex justify-center py-12"><Spinner size="lg" /></div>}
      {state.status === 'error' && (
        <EmptyState title="Could not load your work" description={state.error} action={<Button variant="outline" onClick={reload}>Try again</Button>} />
      )}
      {data && state.status !== 'error' && (
        data.assignments.length === 0 ? (
          <EmptyState
            title={view === 'open' ? 'Nothing to do right now' : 'Nothing done yet'}
            description={view === 'open' ? 'Work given to you will show here.' : 'Work you finish will show here.'}
          />
        ) : (
          <>
            <ul className="space-y-3">
              {data.assignments.map((a) => (
                <MyWorkCard key={a._id} today={data.today} {...actions.cardProps(a)} />
              ))}
            </ul>
            {data.pagination.totalPages > 1 && (
              <div className="flex justify-center">
                <Pagination currentPage={data.pagination.page} totalPages={data.pagination.totalPages} onPageChange={setPage} size="sm" />
              </div>
            )}
          </>
        )
      )}

      {actions.dialogs}
    </div>
  );
};

export default MyWorkPage;
