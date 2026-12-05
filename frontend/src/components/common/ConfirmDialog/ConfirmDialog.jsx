import Modal from '../Modal/Modal';
import Button from '../Buttons/Button';

/**
 * A reusable "are you sure?" dialog built on Modal: a message plus Cancel /
 * Confirm buttons. Use it for anything that discards or changes data.
 *
 *   <ConfirmDialog
 *     isOpen={!!pending}
 *     title="Remove Kurta?"
 *     message="The measurements entered for Kurta will be discarded."
 *     confirmLabel="Remove"
 *     variant="danger"
 *     onConfirm={applyRemoval}
 *     onCancel={() => setPending(null)}
 *   />
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {string} props.title
 * @param {React.ReactNode} [props.message] - body text (or pass children)
 * @param {React.ReactNode} [props.children] - extra body content under the message
 * @param {string} [props.confirmLabel] - default "Confirm"
 * @param {string} [props.cancelLabel] - default "Cancel"
 * @param {'primary'|'danger'|'warning'|'success'} [props.variant] - confirm button style, default "primary"
 * @param {boolean} [props.loading] - confirm in progress (buttons disabled, spinner on confirm)
 * @param {Function} props.onConfirm
 * @param {Function} props.onCancel - Cancel button, the close button, Esc and the backdrop
 * @param {'sm'|'md'|'lg'} [props.size] - default "sm"
 */
const ConfirmDialog = ({
  isOpen,
  title,
  message = null,
  children = null,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
  size = 'sm',
}) => (
  <Modal
    isOpen={isOpen}
    onClose={loading ? () => {} : onCancel}
    title={title}
    size={size}
    footer={(
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onCancel} disabled={loading}>{cancelLabel}</Button>
        <Button variant={variant} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </div>
    )}
  >
    {message && <p className="text-sm text-gray-700">{message}</p>}
    {children}
  </Modal>
);

export default ConfirmDialog;
