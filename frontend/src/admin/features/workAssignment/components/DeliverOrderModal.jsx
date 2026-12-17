import { useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import TextArea from '../../../../components/common/TextArea/TextArea';
import ConfirmDialog from '../../../../components/common/ConfirmDialog/ConfirmDialog';
import QuantityAllocator, { allocatedRows, allocationErrors } from '../../../../components/common/QuantityAllocator';
import { useErrorToast } from '../../../../components/common/Toast';
import * as api from '../api/workAssignmentApi';
import { dayOf, dateOf, lineKeyOf } from '../constants/workAssignment';
import { orderCustomerText } from '../../../../components/common/OrderCustomerLabel';

// Pieces of a set still with workers (the most any one work holds).
const withWorkers = (set) => set.works.reduce((most, w) => Math.max(most, w.open), 0);

/**
 * Hand pieces of the order to the customer, a few at a time. Pieces still
 * with a worker cannot go; pieces that have not finished all their work can,
 * after a warning from the server.
 *
 * @param {Object} props.data - getOrderWork result
 * @param {Function} props.onClose
 * @param {(message: string) => void} props.onDelivered
 */
const DeliverOrderModal = ({ data, onClose, onDelivered }) => {
  const toastErrors = useErrorToast();
  const items = useMemo(() => data.items.flatMap((item) => item.sets.map((set) => {
    const held = withWorkers(set);
    const max = Math.max(set.quantity - set.deliveredPieces - held, 0);
    const ready = Math.max(set.readyPieces - set.deliveredPieces, 0);
    let reason = 'Every piece is delivered.';
    if (set.deliveredPieces < set.quantity && held > 0) reason = `${held} piece(s) are still with workers.`;
    return {
      key: lineKeyOf(set),
      set,
      group: item.clothTypeName,
      label: [set.subTypeName, `Measurement ${set.setNumber}`].filter(Boolean).join(' › '),
      sublabel: `Qty ${set.quantity} · ${ready} ready · ${set.deliveredPieces} delivered`,
      max,
      disabledReason: reason,
    };
  })), [data.items]);

  // Start with every ready piece picked.
  const [picks, setPicks] = useState(() => Object.fromEntries(items
    .map((item) => [item.key, Math.min(Math.max(item.set.readyPieces - item.set.deliveredPieces, 0), item.max)])
    .filter(([, n]) => n > 0)
    .map(([key, n]) => [key, String(n)])));
  const [date, setDate] = useState(data.today);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [notReady, setNotReady] = useState(null);

  const submit = async (confirmNotReady = false) => {
    const rows = allocationErrors(items, picks);
    const found = {};
    if (Object.keys(rows).length) found.rows = rows;
    else if (allocatedRows(picks).length === 0) found.lines = 'Pick the pieces being handed over.';
    setErrors(found);
    if (Object.keys(found).length) {
      toastErrors(found);
      return;
    }
    const byKey = new Map(items.map((item) => [item.key, item.set]));
    const lines = allocatedRows(picks).map(({ key, quantity }) => {
      const set = byKey.get(key);
      return { clothTypeId: set.clothTypeId, subTypeId: set.subTypeId, setKey: set.setKey, pieces: quantity };
    });
    setBusy(true);
    try {
      const result = await api.deliverOrder(data.order._id, { date: dayOf(date), note, lines, confirmNotReady });
      setNotReady(null);
      onDelivered(result?.message || 'Delivered.');
    } catch (err) {
      const warnings = (err.errors || []).filter((e) => e.field === 'notReady');
      if (err.statusCode === 409 && warnings.length) setNotReady({ message: err.message, warnings });
      else {
        setErrors({ form: err.message });
        toastErrors(err.errors, err.message || 'Could not deliver.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Modal
        isOpen
        onClose={busy ? undefined : onClose}
        title={`Deliver · ${orderCustomerText({ name: data.order.customer?.name, orderNumber: data.order.orderNumber })}`}
        size="lg"
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button variant="success" onClick={() => submit(false)} loading={busy} loadingText="Saving…">Deliver</Button>
          </div>
        )}
      >
        <div className="space-y-5">
          {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
          <QuantityAllocator
            id="deliver-pieces"
            label="Pieces handed to the customer"
            helperText="Ready pieces are picked for you. Pieces still with workers cannot be delivered."
            items={items}
            value={picks}
            quantityLabel="Pieces"
            errors={errors.rows || {}}
            error={errors.lines}
            disabled={busy}
            onChange={(next) => {
              setPicks(next);
              if (errors.rows || errors.lines) setErrors({});
            }}
          />
          <DatePicker
            label="Delivered on"
            value={date || undefined}
            minDate={dateOf(data.order.orderDate)}
            maxDate={dateOf(data.today)}
            onChange={(d) => setDate(d || data.today)}
          />
          <TextArea
            label="Note (optional)"
            id="deliver-note"
            rows={2}
            value={note}
            maxLength={data.limits.deliveryNoteMaxLength}
            placeholder="e.g. Collected by brother"
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </Modal>
      <ConfirmDialog
        isOpen={!!notReady}
        title="Not finished"
        message={notReady?.message}
        confirmLabel="Deliver anyway"
        variant="warning"
        size="md"
        loading={busy}
        onConfirm={() => submit(true)}
        onCancel={() => setNotReady(null)}
      >
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-700">
          {(notReady?.warnings || []).map((w) => <li key={w.message}>{w.message}</li>)}
        </ul>
      </ConfirmDialog>
    </>
  );
};

export default DeliverOrderModal;
