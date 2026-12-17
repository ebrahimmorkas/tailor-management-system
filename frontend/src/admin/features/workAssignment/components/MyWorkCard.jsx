import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import {
  STATUS_BADGE, PRIORITY_BADGE, statusLabel, priorityLabel, setLabel, formatDay, daysBetween, piecesText, isOpen, isOutHouse,
} from '../constants/workAssignment';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';

/**
 * One of the signed-in user's own works (My Work, Dashboard). In-house work
 * can be started and marked done; out-house work is recorded by the shop.
 */
const MyWorkCard = ({ assignment: a, today, busy, onStart, onComplete, onDetails }) => {
  const left = a.pieces - a.completedPieces;
  const out = isOutHouse(a);
  const open = isOpen(a);
  const dueIn = a.endDate && today ? daysBetween(today, a.endDate) : null;
  let due = '';
  if (dueIn !== null) {
    if (dueIn < 0) due = open ? `${-dueIn} day(s) late` : 'Was due';
    else if (dueIn === 0) due = 'Due today';
    else due = open ? `Due in ${dueIn} day(s)` : 'Was due';
  }
  return (
    <li className={`rounded-xl border bg-white p-4 shadow-sm ${a.isOverdue ? 'border-red-200' : 'border-gray-200'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <OrderCustomerLabel layout="stacked" size="md" as="p" name={a.customerName} phone={a.customerPhone} orderNumber={a.orderNumber} />
          <p className="text-sm font-medium text-gray-700">{a.workName}</p>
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
      {open && out && <p className="mt-2 text-xs text-gray-500">The shop marks these pieces returned when you bring them back.</p>}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={() => onDetails(a)}>See details</Button>
        {open && !out && a.workStatus === 'ASSIGNED' && (
          <Button variant="outline" onClick={() => onStart(a)} loading={busy} loadingText="Starting…">Start</Button>
        )}
        {open && !out && (
          <Button variant="success" onClick={() => onComplete(a)} disabled={busy}>
            Mark done ({piecesText(left)})
          </Button>
        )}
      </div>
    </li>
  );
};

export default MyWorkCard;
