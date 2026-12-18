import { useCallback, useEffect, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import { useToast } from '../../../../components/common/Toast';
import * as api from '../api/workAssignmentApi';
import GiveWorkModal from './GiveWorkModal';

const NO_FLOW = '__none__';

// The work after `fromWorkId` in the cloth's flow, or ''.
const nextStepOf = (item, fromWorkId) => {
  const steps = item?.flow?.steps || [];
  const index = steps.findIndex((step) => step.workId === fromWorkId);
  return index >= 0 && index < steps.length - 1 ? steps[index + 1].workId : '';
};

/**
 * Moves pieces of one measurement on from one work to the next: loads the
 * order's work, then opens Give Work with the next step of the cloth's flow
 * picked (any other work can be picked). The cloth's steps (flow) can be
 * changed right here. Pieces moved on from an Out House work count as
 * returned.
 *
 * @param {Object} props.row - { orderId, clothTypeId, subTypeId, setKey, done, tentative, nextWork }
 * @param {string} props.fromWorkId
 * @param {boolean} props.canChangeFlow
 * @param {Function} props.onClose
 * @param {(message: string) => void} props.onMoved
 */
const MoveOnModal = ({ row, fromWorkId, canChangeFlow, onClose, onMoved }) => {
  const toast = useToast();
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [flowBusy, setFlowBusy] = useState(false);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    api.getOrderWork(row.orderId, controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err?.name !== 'AbortError') setState({ status: 'error', data: null, error: err.message || 'Could not load the order.' });
      });
    return () => controller.abort();
  }, [row.orderId, reloadKey]);

  const data = state.data;
  const item = data?.items.find((i) => i.clothTypeId === row.clothTypeId);
  const set = item?.sets.find((s) => s.setKey === row.setKey && (s.subTypeId || null) === (row.subTypeId || null));

  if (!set) {
    return (
      <Modal isOpen onClose={onClose} title="Move on" size="md">
        {state.status === 'loading' && <div className="flex justify-center py-10"><Spinner size="lg" /></div>}
        {state.status === 'error' && (
          <EmptyState size="sm" title="Could not load the order" description={state.error} action={<Button variant="outline" onClick={reload}>Try again</Button>} />
        )}
        {state.status === 'ready' && (
          <EmptyState size="sm" title="This measurement is no longer on the order" description="Reload the dashboard and try again." />
        )}
      </Modal>
    );
  }

  const changeFlow = async (value) => {
    setFlowBusy(true);
    try {
      const result = await api.setItemFlow(row.orderId, item.clothTypeId, value === NO_FLOW ? null : value);
      toast.success(result?.message || 'Steps changed.');
      reload();
    } catch (err) {
      toast.error(err.message || 'Could not change the steps.');
    } finally {
      setFlowBusy(false);
    }
  };

  const flowOptions = [
    { value: NO_FLOW, label: 'No fixed steps' },
    ...data.flows.map((f) => ({ value: f._id, label: f.isDefault ? `${f.name} (default)` : f.name })),
  ];
  const nextWorkId = nextStepOf(item, fromWorkId);
  const intro = (
    <div className="rounded-lg border border-gray-200 px-3 py-2.5">
      <p className="text-sm text-gray-700">
        <span className="font-medium text-gray-900">Steps: </span>
        {item.flow ? item.flow.steps.map((s) => s.name).join(' → ') : 'No fixed steps'}
      </p>
      {canChangeFlow && (
        <div className="mt-2 sm:w-72">
          <Dropdown
            size="sm"
            label="Change steps (flow) of this cloth"
            options={flowOptions}
            value={item.flow?.flowId || NO_FLOW}
            disabled={flowBusy}
            onChange={changeFlow}
          />
        </div>
      )}
      {row.tentative > 0 && (
        <p className="mt-2 text-xs text-amber-700">
          Pieces moved on beyond what came back are taken as returned today.
        </p>
      )}
    </div>
  );

  return (
    <GiveWorkModal
      // A new flow suggests a new next step: start the form again.
      key={`${item.flow?.flowId || NO_FLOW}-${state.status}`}
      data={data}
      item={item}
      set={set}
      initialWorkId={nextWorkId}
      fromWorkId={fromWorkId}
      suggestedPieces={row.done + row.tentative}
      intro={intro}
      onClose={onClose}
      onAssigned={onMoved}
    />
  );
};

export default MoveOnModal;
