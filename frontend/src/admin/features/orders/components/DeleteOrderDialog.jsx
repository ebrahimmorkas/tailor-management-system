import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import RadioGroup from '../../../../components/common/Radio';

const STOCK_CHOICES = [
  {
    value: 'return',
    label: 'Yes, return it to stock',
    description: 'The meters cut for this order go back on the rolls they came from.',
  },
  {
    value: 'keep',
    label: 'No, keep it as used',
    description: 'Stock stays as it is (e.g. the cloth is already cut).',
  },
];

/**
 * "Delete order?" - and, when the order still has fabric cut from stock,
 * whether that fabric goes back to stock (an explicit choice, nothing
 * pre-selected). Making an order inactive never asks this.
 *
 * @param {Object|null} props.order - { orderNumber, customer?: { name }, hasStockCuts } - null = closed
 * @param {boolean} props.stockTracked - fabric stock is kept for the vendor
 * @param {boolean} [props.busy]
 * @param {(options: { returnToStock: boolean }) => void} props.onConfirm
 * @param {Function} props.onCancel
 */
const DeleteOrderDialog = ({ order, stockTracked, busy = false, onConfirm, onCancel }) => {
  // The choice belongs to the order it was made for, so each opening starts fresh.
  const [picked, setPicked] = useState({ order: null, value: '' });
  const choice = picked.order === order ? picked.value : '';
  const asksStock = !!order && stockTracked && !!order.hasStockCuts;

  const canDelete = !busy && (!asksStock || !!choice);

  return (
    <Modal
      isOpen={!!order}
      onClose={busy ? undefined : onCancel}
      title="Delete order"
      size={asksStock ? 'md' : 'sm'}
      footer={(
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button
            variant="danger"
            onClick={() => onConfirm({ returnToStock: asksStock && choice === 'return' })}
            disabled={!canDelete}
            loading={busy}
            loadingText="Deleting…"
          >
            Delete
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <p className="text-sm text-gray-700">
          Delete {order?.customer?.name ? <><span className="font-semibold">{order.customer.name}</span>&apos;s order </> : 'order '}
          <span className="font-mono font-semibold">{order?.orderNumber}</span>? Its number can never be used again.
        </p>
        {asksStock && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
            <RadioGroup
              name="order-delete-stock"
              label="Fabric was cut from stock for this order. Return it to stock?"
              required
              options={STOCK_CHOICES}
              value={choice}
              onChange={(value) => setPicked({ order, value })}
              disabled={busy}
            />
          </div>
        )}
      </div>
    </Modal>
  );
};

export default DeleteOrderDialog;
