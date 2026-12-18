import { useState } from 'react';
import {
  GiveModal, ReceiveModal, EditModal, ReassignModal, CancelModal, DetailsDrawer,
} from '../components/AssignmentActionModals';

/**
 * Row actions + their dialogs for work assignments, shared by every screen
 * that lists them (an order's work, the assignments list, the dashboard).
 *
 *   const work = useAssignmentActions({ can, today, limits, onChanged: reload });
 *   <Table actions={work.actions} ... />
 *   <Button onClick={() => work.openAction('receive', row)}>Mark done</Button>
 *   {work.dialogs}
 *
 * @param {Object} opts
 * @param {(permission: string) => boolean} opts.can - WORK_ASSIGNMENT permissions
 * @param {string} opts.today - 'YYYY-MM-DD'
 * @param {Object} opts.limits - { noteMaxLength }
 * @param {Function} opts.onChanged - reload after any change
 * @param {Function} [opts.onMessage] - (message) => void, e.g. toast.success
 * @param {Function} [opts.onClose] - after any dialog closes (saved or cancelled)
 */
const useAssignmentActions = ({ can, today, limits, onChanged, onMessage, onClose }) => {
  // { type: 'give'|'receive'|'edit'|'reassign'|'cancel'|'details', assignment }
  const [open, setOpen] = useState(null);
  const close = () => {
    setOpen(null);
    onClose?.();
  };
  const done = (message, closeIt = true) => {
    if (message && onMessage) onMessage(message);
    if (closeIt) close();
    onChanged();
  };
  const isOpenWork = (row) => row.workStatus === 'ASSIGNED' || row.workStatus === 'IN_PROGRESS';
  const canEdit = can('edit');

  const actions = [
    { label: 'View', variant: 'ghost', onClick: (row) => setOpen({ type: 'details', assignment: row }) },
    canEdit && {
      label: 'Hand over',
      variant: 'secondary',
      show: (row) => row.workStatus === 'ASSIGNED',
      onClick: (row) => setOpen({ type: 'give', assignment: row }),
    },
    canEdit && {
      label: 'Receive',
      variant: 'success',
      show: isOpenWork,
      onClick: (row) => setOpen({ type: 'receive', assignment: row }),
    },
    canEdit && { label: 'Edit', variant: 'secondary', show: isOpenWork, onClick: (row) => setOpen({ type: 'edit', assignment: row }) },
    can('create') && { label: 'Reassign', variant: 'secondary', show: isOpenWork, onClick: (row) => setOpen({ type: 'reassign', assignment: row }) },
    can('delete') && { label: 'Cancel', variant: 'danger', show: isOpenWork, onClick: (row) => setOpen({ type: 'cancel', assignment: row }) },
  ].filter(Boolean);

  const props = open ? { assignment: open.assignment, today, limits, onClose: close, onDone: done } : null;
  const dialogs = open && (
    <>
      {open.type === 'give' && <GiveModal {...props} />}
      {open.type === 'receive' && <ReceiveModal {...props} />}
      {open.type === 'edit' && <EditModal {...props} />}
      {open.type === 'reassign' && <ReassignModal {...props} />}
      {open.type === 'cancel' && <CancelModal {...props} />}
      {open.type === 'details' && (
        <DetailsDrawer assignmentId={open.assignment._id} canEdit={canEdit} onClose={close} onDone={done} />
      )}
    </>
  );

  return {
    actions,
    dialogs,
    openDetails: (assignment) => setOpen({ type: 'details', assignment }),
    // Opens one action's dialog straight away, e.g. openAction('receive', row) for "Mark done".
    openAction: (type, assignment) => setOpen({ type, assignment }),
  };
};

export default useAssignmentActions;
