import { useEffect, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import Spinner from '../../../../components/common/Spinner/Spinner';
import { useErrorToast } from '../../../../components/common/Toast';
import { workLocationLabel, WORK_LOCATION_BADGE } from '../../workMaster/constants/workLocation';
import * as api from '../api/workAssignmentApi';
import {
  PRIORITIES, PRIORITY_BADGE, STATUS_BADGE, statusLabel, priorityLabel, setLabel, formatDay, dayOf, dateOf, isOutHouse, piecesText,
} from '../constants/workAssignment';

const digits = (text, max = 4) => String(text ?? '').replace(/\D/g, '').slice(0, max);

const Footer = ({ onCancel, onConfirm, busy, label, busyText, variant = 'primary', disabled = false }) => (
  <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
    <Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
    <Button variant={variant} onClick={onConfirm} loading={busy} loadingText={busyText} disabled={disabled}>{label}</Button>
  </div>
);

// One line naming the work: "Order 1023 · Kurta › Pathani › Measurement 2 · Stitching → Ahmed".
const AssignmentSummary = ({ assignment }) => (
  <div className="rounded-lg bg-gray-50 px-3 py-2 text-sm">
    <p className="font-medium text-gray-900">
      Order <span className="font-mono">{assignment.orderNumber}</span> · {setLabel(assignment)}
    </p>
    <p className="text-gray-600">
      {assignment.workName} → {assignment.workerName} · {piecesText(assignment.pieces)}
      {assignment.completedPieces > 0 && ` (${assignment.completedPieces} ${isOutHouse(assignment) ? 'returned' : 'done'})`}
    </p>
  </div>
);

// Hand over / give out on a date.
const GiveModal = ({ assignment, today, onClose, onDone }) => {
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const toastErrors = useErrorToast();
  const out = isOutHouse(assignment);
  const confirm = async () => {
    setBusy(true);
    try {
      const result = await api.giveAssignment(assignment._id, dayOf(date));
      onDone(result?.message || (out ? 'Given out.' : 'Handed over.'));
    } catch (err) {
      toastErrors(err.errors, err.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      title={out ? 'Give out' : 'Hand over'}
      size="sm"
      footer={<Footer onCancel={onClose} onConfirm={confirm} busy={busy} label={out ? 'Given out' : 'Handed over'} busyText="Saving…" />}
    >
      <div className="space-y-4">
        <AssignmentSummary assignment={assignment} />
        <DatePicker label={out ? 'Given out on' : 'Handed over on'} value={date || undefined} maxDate={dateOf(today)} onChange={(d) => setDate(d || today)} />
      </div>
    </Modal>
  );
};

// Pieces done (in house) / returned (out house).
const ReceiveModal = ({ assignment, today, limits, onClose, onDone }) => {
  const left = assignment.pieces - assignment.completedPieces;
  const [pieces, setPieces] = useState(String(left));
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toastErrors = useErrorToast();
  const out = isOutHouse(assignment);
  const confirm = async () => {
    const n = Number(pieces);
    if (!Number.isInteger(n) || n < 1 || n > left) {
      const message = `Enter 1 to ${left}.`;
      setError(message);
      toastErrors(message);
      return;
    }
    setBusy(true);
    try {
      const result = await api.receiveAssignment(assignment._id, { pieces: n, date: dayOf(date), note });
      onDone(result?.message || 'Saved.');
    } catch (err) {
      toastErrors(err.errors, err.message || 'Could not save.');
      setError(err.message || '');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      title={out ? 'Record return' : 'Mark done'}
      size="sm"
      footer={<Footer onCancel={onClose} onConfirm={confirm} busy={busy} label="Save" busyText="Saving…" variant="success" />}
    >
      <div className="space-y-4">
        <AssignmentSummary assignment={assignment} />
        <InputField
          label={out ? `Pieces returned (of ${left} still out)` : `Pieces done (of ${left} left)`}
          id="receive-pieces"
          inputMode="numeric"
          value={pieces}
          error={error}
          onChange={(e) => {
            setPieces(digits(e.target.value));
            setError('');
          }}
        />
        <DatePicker
          label={out ? 'Returned on' : 'Done on'}
          value={date || undefined}
          minDate={dateOf(assignment.givenDate)}
          maxDate={dateOf(today)}
          onChange={(d) => setDate(d || today)}
        />
        <TextArea
          label="Note (optional)"
          id="receive-note"
          rows={2}
          value={note}
          maxLength={limits.noteMaxLength}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
    </Modal>
  );
};

// Pieces, priority, dates, instructions.
const EditModal = ({ assignment, limits, onClose, onDone }) => {
  const [pieces, setPieces] = useState(String(assignment.pieces));
  const [priority, setPriority] = useState(assignment.priority);
  const [startDate, setStartDate] = useState(assignment.startDate);
  const [endDate, setEndDate] = useState(assignment.endDate);
  const [instructions, setInstructions] = useState(assignment.instructions || '');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const toastErrors = useErrorToast();
  const confirm = async () => {
    const found = {};
    const n = Number(pieces);
    const min = Math.max(assignment.completedPieces, 1);
    if (!Number.isInteger(n) || n < min) found.pieces = `At least ${min}.`;
    if (startDate && endDate && dayOf(endDate) < dayOf(startDate)) found.endDate = 'End date cannot be before the start date.';
    setErrors(found);
    if (Object.keys(found).length) {
      toastErrors(found);
      return;
    }
    setBusy(true);
    try {
      const result = await api.updateAssignment(assignment._id, {
        pieces: n, priority, startDate: dayOf(startDate), endDate: dayOf(endDate), instructions,
      });
      onDone(result?.message || 'Work updated.');
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field, e.message]));
      setErrors({ ...fieldErrors, form: err.message });
      toastErrors(fieldErrors, err.message || 'Could not save.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      title="Edit work"
      size="md"
      footer={<Footer onCancel={onClose} onConfirm={confirm} busy={busy} label="Save" busyText="Saving…" />}
    >
      <div className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
        <AssignmentSummary assignment={assignment} />
        <InputField
          label="Pieces"
          id="edit-pieces"
          inputMode="numeric"
          value={pieces}
          error={errors.pieces}
          onChange={(e) => setPieces(digits(e.target.value))}
        />
        <div>
          <p className="mb-1 text-sm font-medium text-gray-700">Priority</p>
          <SegmentedControl ariaLabel="Priority" size="md" options={PRIORITIES} value={priority} onChange={setPriority} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DatePicker label="Start date" clearable value={startDate || undefined} onChange={setStartDate} />
          <DatePicker label="End date" clearable value={endDate || undefined} error={errors.endDate} onChange={setEndDate} />
        </div>
        <TextArea
          label="Instructions"
          id="edit-instructions"
          rows={3}
          value={instructions}
          maxLength={limits.instructionsMaxLength}
          showCharCount
          onChange={(e) => setInstructions(e.target.value)}
        />
      </div>
    </Modal>
  );
};

// The pieces left go to another worker.
const ReassignModal = ({ assignment, limits, onClose, onDone }) => {
  const [workers, setWorkers] = useState({ status: 'loading', list: [], error: '' });
  const [workerId, setWorkerId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toastErrors = useErrorToast();
  const left = assignment.pieces - assignment.completedPieces;

  useEffect(() => {
    const controller = new AbortController();
    api.getWorkers(assignment.workId, controller.signal)
      .then((result) => setWorkers({ status: 'ready', list: (result.workers || []).filter((w) => w._id !== assignment.workerId), error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setWorkers({ status: 'error', list: [], error: err.message || 'Could not load workers.' });
      });
    return () => controller.abort();
  }, [assignment.workId, assignment.workerId]);

  const confirm = async () => {
    if (!workerId) {
      setError('Pick the worker.');
      toastErrors('Pick the worker.');
      return;
    }
    setBusy(true);
    try {
      const result = await api.reassignAssignment(assignment._id, workerId, note);
      onDone(result?.message || 'Reassigned.');
    } catch (err) {
      setError(err.message || '');
      toastErrors(err.errors, err.message || 'Could not reassign.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      title="Reassign work"
      size="md"
      footer={<Footer onCancel={onClose} onConfirm={confirm} busy={busy} label={`Reassign ${piecesText(left)}`} busyText="Reassigning…" />}
    >
      <div className="space-y-4">
        <AssignmentSummary assignment={assignment} />
        <p className="text-sm text-gray-600">
          The {piecesText(left)} not yet {isOutHouse(assignment) ? 'returned' : 'done'} go to the new worker, not handed over yet.
          {assignment.completedPieces > 0 && ` ${assignment.workerName} keeps the ${assignment.completedPieces} already done.`}
        </p>
        <Dropdown
          label="New worker"
          required
          searchable
          options={workers.list.map((w) => ({ value: w._id, label: w.openPieces ? `${w.name} — holding ${piecesText(w.openPieces)}` : `${w.name} — free` }))}
          value={workerId}
          disabled={workers.status !== 'ready'}
          placeholder={workers.status === 'loading' ? 'Loading workers…' : workers.list.length ? 'Pick a worker' : 'Nobody else does this work'}
          error={error || (workers.status === 'error' ? workers.error : '')}
          onChange={(value) => {
            setWorkerId(value || '');
            setError('');
          }}
        />
        <TextArea label="Note (optional)" id="reassign-note" rows={2} value={note} maxLength={limits.noteMaxLength} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Modal>
  );
};

// Cancel (nothing done) / close at what was done.
const CancelModal = ({ assignment, limits, onClose, onDone }) => {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const toastErrors = useErrorToast();
  const done = assignment.completedPieces;
  const confirm = async () => {
    setBusy(true);
    try {
      const result = await api.cancelAssignment(assignment._id, reason);
      onDone(result?.message || 'Work cancelled.');
    } catch (err) {
      toastErrors(err.errors, err.message || 'Could not cancel.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      isOpen
      onClose={busy ? undefined : onClose}
      title={done ? 'Close work' : 'Cancel work'}
      size="md"
      footer={<Footer onCancel={onClose} onConfirm={confirm} busy={busy} label={done ? 'Close work' : 'Cancel work'} busyText="Saving…" variant="danger" />}
    >
      <div className="space-y-4">
        <AssignmentSummary assignment={assignment} />
        <p className="text-sm text-gray-700">
          {done
            ? `${done} piece(s) are already done, so this work is closed at ${done}. The other ${assignment.pieces - done} can be given again.`
            : 'The pieces go back to the order and can be given again.'}
          {isOutHouse(assignment) && assignment.workStatus === 'IN_PROGRESS' && ' Make sure you have collected them from the worker.'}
        </p>
        <TextArea label="Reason (optional)" id="cancel-reason" rows={2} value={reason} maxLength={limits.noteMaxLength} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
};

const HISTORY_LABELS = {
  ASSIGNED: 'Given',
  UPDATED: 'Changed',
  GIVEN: 'Handed over',
  RECEIVED: 'Received',
  RECEIPT_UNDONE: 'Receipt undone',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
  CLOSED: 'Closed',
  REASSIGNED_TO: 'Reassigned',
  REASSIGNED_FROM: 'Reassigned from',
};

const Field = ({ label, children }) => (
  <div className="min-w-0">
    <dt className="text-xs text-gray-500">{label}</dt>
    <dd className="text-sm text-gray-900 break-words">{children}</dd>
  </div>
);

// One assignment in full: details, receipts and history (a side panel).
const DetailsDrawer = ({ assignmentId, canEdit, onClose, onDone }) => {
  const [state, setState] = useState({ status: 'loading', assignment: null, error: '' });
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const toastErrors = useErrorToast();

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: 'loading' }));
    api.getAssignment(assignmentId, controller.signal)
      .then((assignment) => setState({ status: 'ready', assignment, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setState({ status: 'error', assignment: null, error: err.message || 'Could not load the work.' });
      });
    return () => controller.abort();
  }, [assignmentId, reload]);

  const a = state.assignment;
  const undo = async () => {
    setBusy(true);
    try {
      const result = await api.undoReceipt(a._id);
      onDone(result?.message || 'Undone.', false);
      setReload((n) => n + 1);
    } catch (err) {
      toastErrors(err.errors, err.message || 'Could not undo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} title="Work details" placement="right" size="md">
      {state.status === 'loading' && !a && <div className="flex justify-center py-10"><Spinner /></div>}
      {state.status === 'error' && <p className="text-sm text-red-600">{state.error}</p>}
      {a && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <Badge variant={STATUS_BADGE[a.workStatus]} dot>{statusLabel(a)}</Badge>
            <Badge variant={PRIORITY_BADGE[a.priority]}>{priorityLabel(a.priority)}</Badge>
            <Badge variant={WORK_LOCATION_BADGE[a.workLocation]}>{workLocationLabel(a.workLocation)}</Badge>
            {a.isOverdue && <Badge variant="red">Overdue</Badge>}
          </div>
          <dl className="grid grid-cols-2 gap-3">
            <Field label="Order"><span className="font-mono">{a.orderNumber}</span>{a.customerName ? ` · ${a.customerName}` : ''}</Field>
            <Field label="Measurement">{setLabel(a)}</Field>
            <Field label="Work">{a.workName}</Field>
            <Field label="Worker">{a.workerName}</Field>
            <Field label="Pieces">{a.completedPieces} of {a.pieces} {isOutHouse(a) ? 'returned' : 'done'}</Field>
            <Field label={isOutHouse(a) ? 'Given out' : 'Handed over'}>{formatDay(a.givenDate)}</Field>
            <Field label="Start date">{formatDay(a.startDate)}</Field>
            <Field label="End date">{formatDay(a.endDate)}</Field>
            {a.completedDate && <Field label="Completed">{formatDay(a.completedDate)}</Field>}
            {a.cancelReason && <Field label="Reason">{a.cancelReason}</Field>}
          </dl>
          {a.instructions && (
            <div>
              <p className="text-xs text-gray-500">Instructions</p>
              <p className="whitespace-pre-line rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{a.instructions}</p>
            </div>
          )}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-gray-900">{isOutHouse(a) ? 'Returns' : 'Done'}</p>
              {canEdit && a.receipts.length > 0 && a.workStatus !== 'CANCELLED' && (
                <Button size="xs" variant="ghost" onClick={undo} loading={busy}>Undo last</Button>
              )}
            </div>
            {a.receipts.length === 0 ? (
              <p className="text-sm text-gray-500">Nothing yet.</p>
            ) : (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                {a.receipts.map((r, i) => (
                  // eslint-disable-next-line react/no-array-index-key
                  <li key={i} className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm">
                    <span>{piecesText(r.pieces)} · {formatDay(r.date)}</span>
                    <span className="text-gray-500">{[r.note, r.recordedByName].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold text-gray-900">History</p>
            <ol className="space-y-3 border-l border-gray-200 pl-4">
              {(a.history || []).map((h, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <li key={i} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-gray-400" aria-hidden="true" />
                  <p className="font-medium text-gray-900">{HISTORY_LABELS[h.action] || h.action}</p>
                  {h.note && <p className="text-gray-600 break-words">{h.note}</p>}
                  <p className="text-xs text-gray-500">{new Date(h.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}{h.byName ? ` · ${h.byName}` : ''}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </Modal>
  );
};

export { GiveModal, ReceiveModal, EditModal, ReassignModal, CancelModal, DetailsDrawer };
