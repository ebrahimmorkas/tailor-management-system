import { useMemo } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';
import { WORK_LOCATIONS } from '../../workMaster/constants/workLocation';
import { setLabel, formatDay, piecesText } from '../constants/workAssignment';

// Rows of one order together, in the order they came (soonest delivery first).
const groupByOrder = (rows) => {
  const groups = new Map();
  rows.forEach((row) => {
    if (!groups.has(row.orderId)) groups.set(row.orderId, { ...row, rows: [] });
    groups.get(row.orderId).rows.push(row);
  });
  return [...groups.values()];
};

/**
 * One step card opened: the pieces done at this work and waiting for the
 * next one, per order and measurement. Each can be moved on (Give Work for
 * the next step); Out House work due back shows who has it, to confirm what
 * came back (some or all).
 *
 * @param {Object} props.step - { work: { _id, name, workLocation }, done, tentative, rows }
 * @param {boolean} props.canMove - may give work
 * @param {boolean} props.canConfirm - may receive work
 * @param {(row) => void} props.onMove
 * @param {(assignment) => void} props.onConfirm
 * @param {(orderId: string) => void} props.onOpenOrder
 * @param {Function} props.onClose
 */
const StepBoardModal = ({ step, canMove, canConfirm, onMove, onConfirm, onOpenOrder, onClose }) => {
  const groups = useMemo(() => groupByOrder(step.rows), [step.rows]);
  const out = step.work.workLocation === WORK_LOCATIONS.OUT_HOUSE;
  const total = step.done + step.tentative;
  const title = `${step.work.name} done${out ? ' (tentatively)' : ''}`;

  return (
    <Modal isOpen onClose={onClose} title={title} size="xl">
      <div className="space-y-4">
        <p className="text-sm text-gray-600">
          {total === 0
            ? 'Nothing is waiting here.'
            : out
              ? `${piecesText(step.done)} came back and ${piecesText(step.tentative)} were due back by today (not confirmed yet). Confirm what came back, or move pieces to the next step.`
              : `${piecesText(step.done)} finished ${step.work.name} and are waiting for the next step.`}
        </p>
        {groups.length === 0 ? (
          <EmptyState size="sm" title="Nothing waiting" description={`Pieces show here once ${step.work.name} is done for them.`} />
        ) : (
          <ul className="space-y-3">
            {groups.map((group) => (
              <li key={group.orderId} className="rounded-xl border border-gray-200 bg-white">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 bg-gray-50 px-3 py-2.5 rounded-t-xl">
                  <button type="button" onClick={() => onOpenOrder(group.orderId)} className="min-w-0 text-left hover:underline focus:outline-none focus:underline">
                    <OrderCustomerLabel layout="stacked" name={group.customerName} phone={group.customerPhone} orderNumber={group.orderNumber} />
                  </button>
                  {group.deliveryDate && <span className="text-xs text-gray-500">Deliver by {formatDay(group.deliveryDate)}</span>}
                </div>
                <ul className="divide-y divide-gray-100">
                  {group.rows.map((row) => (
                    <li key={`${row.clothTypeId}-${row.subTypeId}-${row.setKey}`} className="space-y-2 px-3 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900">{setLabel(row)}</p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {row.done > 0 && <Badge size="sm" variant="green">{row.done} {out ? 'returned' : 'done'}</Badge>}
                            {row.tentative > 0 && <Badge size="sm" variant="yellow">{row.tentative} due back</Badge>}
                            <span className="text-xs text-gray-500">of {piecesText(row.quantity)} · next: {row.nextWork.name}</span>
                          </div>
                        </div>
                        {canMove && (
                          <Button size="sm" onClick={() => onMove(row)}>Move to {row.nextWork.name}</Button>
                        )}
                      </div>
                      {row.dueBack.length > 0 && (
                        <ul className="flex flex-wrap gap-2">
                          {row.dueBack.map((a) => (
                            <li key={a._id} className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-sm">
                              <span>
                                <span className="font-medium text-gray-900">{a.workerName}</span>
                                <span className="text-gray-700"> · {piecesText(a.pieces - a.completedPieces)} out</span>
                                <span className={a.isOverdue ? 'font-semibold text-red-600' : 'text-amber-800'}>
                                  {' '}· {a.isOverdue ? `was due ${formatDay(a.endDate)}` : 'due today'}
                                </span>
                              </span>
                              {canConfirm && (
                                <Button size="xs" variant="success" onClick={() => onConfirm(a)}>Confirm returned</Button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};

export default StepBoardModal;
