import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Stepper from '../../../../components/common/Stepper/Stepper';

/**
 * One flow, read-only: its details and its steps top to bottom.
 *
 * @param {Object} props.flow - { name, code, description, isDefault, status, steps: [{ name }] }
 * @param {Function} props.onClose
 * @param {Function} [props.onEdit] - shows an Edit button when given
 */
const FlowViewModal = ({ flow, onClose, onEdit }) => (
  <Modal
    isOpen
    onClose={onClose}
    title={flow.name}
    size="md"
    footer={(
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose}>Close</Button>
        {onEdit && <Button onClick={onEdit}>Edit flow</Button>}
      </div>
    )}
  >
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm text-gray-600">{flow.code}</span>
        {flow.isDefault && <Badge variant="blue" size="sm">Default</Badge>}
        <Badge variant={flow.status === 'A' ? 'green' : 'gray'} size="sm" dot>
          {flow.status === 'A' ? 'Active' : 'Inactive'}
        </Badge>
        <span className="text-sm text-gray-500">· {flow.steps.length} step{flow.steps.length === 1 ? '' : 's'}</span>
      </div>
      {flow.description && <p className="text-sm text-gray-700 break-words">{flow.description}</p>}
      <Stepper
        variant="vertical"
        currentStep={-1}
        steps={flow.steps.map((step, index) => ({ key: `${index}-${step.name}`, label: step.name }))}
      />
    </div>
  </Modal>
);

export default FlowViewModal;
