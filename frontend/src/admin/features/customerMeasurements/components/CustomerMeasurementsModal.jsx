import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import CustomerMeasurementsPanel from './CustomerMeasurementsPanel';
import { useProfileFormData } from '../hooks';

/**
 * One customer's saved measurements in a dialog - e.g. from the Customers
 * list. Needs Customer Measurements 'view'; changes follow its permissions.
 *
 * @param {{ _id: string, name?: string, billNumber?: string }} props.customer
 * @param {Function} props.onClose
 */
const CustomerMeasurementsModal = ({ customer, onClose }) => {
  const access = useModuleAccess('CUSTOMER_MEASUREMENTS');
  const form = useProfileFormData(access.can('view'));
  const writable = !access.readOnly && !!form.data?.access.write;
  const can = {
    create: writable && access.can('create'),
    edit: writable && access.can('edit'),
    delete: writable && access.can('delete'),
  };
  return (
    <Modal isOpen onClose={onClose} title={`Measurements · ${customer.name || `Bill ${customer.billNumber}`}`} size="xl">
      {form.status === 'loading' && <div className="flex justify-center py-10"><Spinner size="lg" /></div>}
      {form.status === 'error' && (
        <EmptyState size="sm" title="Could not load the measurements" description={form.error} action={<Button variant="outline" onClick={form.reload}>Try again</Button>} />
      )}
      {form.status === 'ready' && <CustomerMeasurementsPanel formData={form.data} customerId={customer._id} can={can} />}
    </Modal>
  );
};

export default CustomerMeasurementsModal;
