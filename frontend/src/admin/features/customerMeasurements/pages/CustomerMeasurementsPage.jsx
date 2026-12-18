import { useState } from 'react';
import Button from '../../../../components/common/Buttons/Button';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import Alert from '../../../../components/common/Alert/Alert';
import AccessState from '../../../../components/common/AccessState';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import CustomerPicker from '../../customers/components/CustomerPicker';
import * as api from '../api/customerMeasurementsApi';
import CustomerMeasurementsPanel from '../components/CustomerMeasurementsPanel';
import { useProfileFormData } from '../hooks';

/**
 * Customer Measurements (/admin/customer-measurements): pick a customer (or
 * add one), then see and change their saved measurements cloth by cloth.
 */
const CustomerMeasurementsPage = () => {
  const access = useModuleAccess('CUSTOMER_MEASUREMENTS');
  const canView = access.can('view');
  const form = useProfileFormData(canView);
  const [customer, setCustomer] = useState(null);

  if (!canView) return <AccessState variant="denied" className="max-w-3xl mx-auto p-6" />;

  const writable = !access.readOnly && !!form.data?.access.write;
  const can = {
    create: writable && access.can('create'),
    edit: writable && access.can('edit'),
    delete: writable && access.can('delete'),
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Customer Measurements</h1>
        <p className="text-sm text-gray-500">Each customer&apos;s saved measurements. New orders are filled from them and keep them up to date.</p>
      </div>

      {access.readOnly && (
        <Alert variant="warning" title="Customer Measurements is read-only for your account">Measurements can be seen but not changed right now.</Alert>
      )}

      {form.status === 'loading' && <div className="flex justify-center py-16"><Spinner size="lg" /></div>}
      {form.status === 'error' && (
        <EmptyState title="Could not load Customer Measurements" description={form.error} action={<Button onClick={form.reload}>Try again</Button>} />
      )}
      {form.status === 'ready' && (
        <>
          <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
            <CustomerPicker
              id="measurements-customer"
              label="Customer"
              value={customer}
              onChange={setCustomer}
              searchCustomers={api.searchCustomers}
              createCustomer={api.createCustomer}
              canCreate={can.create && !!form.data.customerConfig}
              config={form.data.customerConfig}
            />
          </section>
          {customer ? (
            <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
              <CustomerMeasurementsPanel key={customer._id} formData={form.data} customerId={customer._id} can={can} />
            </section>
          ) : (
            <EmptyState size="sm" title="Pick a customer" description="Search by name, phone or bill number - or add a new customer." />
          )}
        </>
      )}
    </div>
  );
};

export default CustomerMeasurementsPage;
