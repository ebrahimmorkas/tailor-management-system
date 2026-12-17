import { useState } from 'react';
import Button from '../../../../components/common/Buttons/Button';
import Modal from '../../../../components/common/Modal/Modal';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import { useErrorToast } from '../../../../components/common/Toast';
import * as api from '../api/workAssignmentApi';
import { setLabel } from '../constants/workAssignment';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';

// Mark some / all pieces done.
const CompleteMyWorkModal = ({ assignment, limits, onClose, onDone }) => {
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
        <div className="rounded-lg bg-gray-50 px-3 py-2 text-sm">
          <OrderCustomerLabel as="p" name={assignment.customerName} phone={assignment.customerPhone} orderNumber={assignment.orderNumber} />
          <p className="text-gray-700">{assignment.workName} · {setLabel(assignment)}</p>
        </div>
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

export default CompleteMyWorkModal;
