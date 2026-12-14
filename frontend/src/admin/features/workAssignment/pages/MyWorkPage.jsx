import { useCallback, useEffect, useState } from 'react';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Modal from '../../../../components/common/Modal/Modal';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import StatCard from '../../../../components/common/StatCard/StatCard';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import { useToast, useErrorToast } from '../../../../components/common/Toast';
import * as api from '../api/workAssignmentApi';
import {
  STATUS_BADGE, PRIORITY_BADGE, statusLabel, priorityLabel, setLabel, formatDay, daysBetween, piecesText,
} from '../constants/workAssignment';

const VIEWS = [
  { value: 'open', label: 'To do' },
  { value: 'done', label: 'Done' },
];
const PAGE_SIZE = 20;

// Mark some / all pieces done.
const CompleteModal = ({ assignment, limits, onClose, onDone }) => {
  const left = assignment.pieces - assignment.completedPieces;
  const [pieces, setPieces] = useState(String(left));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toastErrors = useErrorToast();
  const save = async () => {
    const n = Number(pieces);
    if (!Number.isInteger(n) || n < 1 || n > left) {
      setError(`Enter 1 to ${left}.`);
      toastErrors(`Enter 1 to ${left}.`);
      return;
    }
    setBusy(true);
    try {
      const result = await api.completeMyWork(assignment._id, n, note);
      onDone(result?.message || 'Saved.');
    } catch (err) {
      setError(err.message || '');
      toastErrors(err.errors, err.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      title="Mark done"
      size="sm"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="success" onClick={save} loading={busy} loadingText="Saving…">Save</Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-700">{assignment.workName} · Order <span className="font-mono">{assignment.orderNumber}</span> · {setLabel(assignment)}</p>
        <InputField
          label={`Pieces done today (of ${left} left)`}
          id="my-work-pieces"
          inputMode="numeric"
          value={pieces}
          error={error}
          onChange={(e) => {
            setPieces(e.target.value.replace(/\D/g, '').slice(0, 4));
            setError('');
          }}
        />
        <TextArea label="Note (optional)" id="my-work-note" rows={2} value={note} maxLength={limits?.noteMaxLength} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
};

const WorkCard = ({ assignment: a, today, busy, onStart, onComplete }) => {
  const left = a.pieces - a.completedPieces;
  const dueIn = a.endDate && today ? daysBetween(today, a.endDate) : null;
  let due = '';
  if (dueIn !== null) {
    if (dueIn < 0) due = `${-dueIn} day(s) late`;
    else if (dueIn === 0) due = 'Due today';
    else due = `Due in ${dueIn} day(s)`;
  }
  return (
    <li className={`rounded-xl border bg-white p-4 shadow-sm ${a.isOverdue ? 'border-red-200' : 'border-gray-200'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-base font-semibold text-gray-900">{a.workName}</p>
          <p className="text-sm text-gray-600">Order <span className="font-mono">{a.orderNumber}</span>{a.customerName ? ` · ${a.customerName}` : ''}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <Badge variant={STATUS_BADGE[a.workStatus]} dot>{statusLabel(a)}</Badge>
          {a.priority !== 'NORMAL' && <Badge variant={PRIORITY_BADGE[a.priority]}>{priorityLabel(a.priority)}</Badge>}
        </div>
      </div>
      <p className="mt-2 text-sm text-gray-800">{setLabel(a)} · {a.completedPieces}/{a.pieces} done</p>
      <p className={`text-xs ${a.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
        {[a.givenDate && `Given ${formatDay(a.givenDate)}`, a.startDate && `Start ${formatDay(a.startDate)}`, a.endDate && `${due} (${formatDay(a.endDate)})`, a.completedDate && `Done ${formatDay(a.completedDate)}`]
          .filter(Boolean).join(' · ') || 'No dates set'}
      </p>
      {a.instructions && <p className="mt-2 whitespace-pre-line rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{a.instructions}</p>}
      {(a.workStatus === 'ASSIGNED' || a.workStatus === 'IN_PROGRESS') && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
          {a.workStatus === 'ASSIGNED' && (
            <Button variant="outline" onClick={() => onStart(a)} loading={busy} loadingText="Starting…">Start</Button>
          )}
          <Button variant="success" onClick={() => onComplete(a)} disabled={busy}>
            Mark done ({piecesText(left)})
          </Button>
        </div>
      )}
    </li>
  );
};

/**
 * My Work (/admin/my-work): the signed-in user's own IN-HOUSE work - what to
 * do next (most important and earliest due first), start it, mark pieces
 * done. Out-house work is recorded by the shop on Work Assignment.
 */
const MyWorkPage = () => {
  const toast = useToast();
  const [view, setView] = useState('open');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [busyId, setBusyId] = useState(null);
  const [completing, setCompleting] = useState(null);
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

  const start = async (a) => {
    setBusyId(a._id);
    try {
      const result = await api.startMyWork(a._id);
      toast.success(result?.message || 'Started.');
      reload();
    } catch (err) {
      toast.error(err.message || 'Could not start.');
    } finally {
      setBusyId(null);
    }
  };

  const data = state.data;
  const summary = data?.summary;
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
                <WorkCard key={a._id} assignment={a} today={data.today} busy={busyId === a._id} onStart={start} onComplete={setCompleting} />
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

      {completing && (
        <CompleteModal
          assignment={completing}
          limits={data?.limits}
          onClose={() => setCompleting(null)}
          onDone={(message) => {
            toast.success(message);
            setCompleting(null);
            reload();
          }}
        />
      )}
    </div>
  );
};

export default MyWorkPage;
