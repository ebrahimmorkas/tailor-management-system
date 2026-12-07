import { useCallback, useState } from 'react';
import * as api from '../api/ordersApi';
import { useToast } from '../../../../components/common/Toast';

/**
 * Activate / deactivate / delete for orders - shared by the list and the
 * order view. The server's message is shown as is (it says how many meters
 * went back to stock, and any that could not).
 *
 * @param {Object} options
 * @param {(action: 'status'|'delete', order) => void} options.onDone - after a successful change
 * @returns {{ busyId, deleting, pendingDelete, changeStatus, requestDelete, cancelDelete, confirmDelete }}
 */
const useOrderActions = ({ onDone }) => {
  const toast = useToast();
  const [busyId, setBusyId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  /** @param {'A'|'I'} nextStatus */
  const changeStatus = useCallback(async (order, nextStatus) => {
    setBusyId(order._id);
    try {
      await (nextStatus === 'A' ? api.activateOrder(order._id) : api.deactivateOrder(order._id));
      toast.success(`Order ${order.orderNumber} marked ${nextStatus === 'A' ? 'active' : 'inactive'}.`);
      onDone('status', order);
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setBusyId(null);
    }
  }, [toast, onDone]);

  const requestDelete = useCallback((order) => setPendingDelete(order), []);
  const cancelDelete = useCallback(() => setPendingDelete(null), []);

  const confirmDelete = useCallback(async ({ returnToStock }) => {
    const order = pendingDelete;
    if (!order) return;
    setDeleting(true);
    setBusyId(order._id);
    try {
      const result = await api.deleteOrder(order._id, { returnToStock });
      toast.success(result?.message || `Order ${order.orderNumber} deleted.`);
      setPendingDelete(null);
      onDone('delete', order);
    } catch (err) {
      toast.error(err.message || 'The order could not be deleted.');
    } finally {
      setDeleting(false);
      setBusyId(null);
    }
  }, [pendingDelete, toast, onDone]);

  return { busyId, deleting, pendingDelete, changeStatus, requestDelete, cancelDelete, confirmDelete };
};

export default useOrderActions;
