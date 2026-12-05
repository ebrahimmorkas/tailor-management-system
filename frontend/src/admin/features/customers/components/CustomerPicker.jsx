import { useCallback, useEffect, useState } from 'react';
import Autocomplete from '../../../../components/common/Autocomplete/Autocomplete';
import Button from '../../../../components/common/Buttons/Button';
import Avatar from '../../../../components/common/Avatar/Avatar';
import { useToast } from '../../../../components/common/Toast';
import CustomerFormModal from './CustomerFormModal';

const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_MAX_LENGTH = 254;
const KEEP_ALL = () => true; // the server already filtered

const optionLabel = (customer) => [
  customer.name || 'Unnamed customer',
  customer.phoneNumber,
  `Bill ${customer.billNumber}`,
].filter(Boolean).join(' · ');

const fieldErrorsOf = (err) => {
  const fieldErrors = {};
  (err?.errors || []).forEach((e) => {
    if (e.field && !fieldErrors[e.field]) fieldErrors[e.field] = e.message;
  });
  return fieldErrors;
};

const Detail = ({ label, value }) => (value ? (
  <div className="min-w-0">
    <dt className="text-xs text-gray-500">{label}</dt>
    <dd className="text-sm text-gray-900 break-words">{value}</dd>
  </div>
) : null);

/**
 * Pick an existing customer (server-side search as you type) or add a new
 * one in place. Reusable by any screen that needs "the customer": the caller
 * supplies the search / create calls, so each module uses its own endpoints
 * and permissions.
 *
 * @param {Object} props
 * @param {Object|null} props.value - the chosen customer
 * @param {(customer: Object|null) => void} props.onChange
 * @param {(params: { search: string }, signal: AbortSignal) => Promise<{ customers: Array }>} props.searchCustomers
 * @param {(body: Object) => Promise<Object>} [props.createCustomer] - returns the created customer
 * @param {boolean} [props.canCreate] - show "New customer" (needs createCustomer + config)
 * @param {Object|null} [props.config] - customer form config ({ displayITSNumberField, billNumber })
 * @param {string} [props.label]
 * @param {string} [props.error]
 * @param {boolean} [props.disabled]
 * @param {string} [props.id]
 */
const CustomerPicker = ({
  value,
  onChange,
  searchCustomers,
  createCustomer = null,
  canCreate = false,
  config = null,
  label = 'Customer',
  error = '',
  disabled = false,
  id = 'customer-picker',
}) => {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [formOpen, setFormOpen] = useState(false);

  const showIts = !!config?.displayITSNumberField;
  const allowCreate = canCreate && !!createCustomer && !!config;

  useEffect(() => {
    const handle = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [query]);

  // Search only while nothing is chosen; the newest customers show before
  // anything is typed.
  useEffect(() => {
    if (value || disabled) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setSearchError('');
    searchCustomers({ search: debouncedQuery }, controller.signal)
      .then((result) => {
        setOptions(result.customers || []);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setOptions([]);
        setSearchError(err?.message || 'Could not search customers.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [debouncedQuery, value, disabled, searchCustomers]);

  const handleSelect = useCallback((option) => {
    const customer = options.find((c) => c._id === option.value);
    if (!customer) return;
    setQuery('');
    setDebouncedQuery('');
    onChange(customer);
  }, [options, onChange]);

  const handleCreate = async (body) => {
    try {
      const created = await createCustomer(body);
      toast.success(`Customer added - Bill No. ${created.billNumber}.`);
      setFormOpen(false);
      onChange(created);
      return { success: true };
    } catch (err) {
      return { success: false, message: err?.message, fieldErrors: fieldErrorsOf(err) };
    }
  };

  if (value) {
    return (
      <div>
        {label && <p className="mb-1 block text-sm font-medium text-gray-700">{label}</p>}
        <div className="flex flex-col gap-3 rounded-xl border border-blue-100 bg-blue-50/50 p-4 sm:flex-row sm:items-start">
          <Avatar name={value.name || 'Customer'} size="md" />
          <dl className="grid flex-1 grid-cols-1 gap-x-6 gap-y-2 min-w-0 sm:grid-cols-2 lg:grid-cols-3">
            <Detail label="Name" value={value.name || 'Unnamed customer'} />
            <Detail label="Bill No." value={value.billNumber} />
            <Detail label="Phone" value={value.phoneNumber} />
            <Detail label="WhatsApp" value={value.whatsappNumber} />
            <Detail label="Email" value={value.email} />
            {showIts && <Detail label="ITS No." value={value.itsNumber} />}
          </dl>
          {!disabled && (
            <Button variant="outline" size="sm" onClick={() => onChange(null)} className="self-start shrink-0">
              Change
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <Autocomplete
          id={id}
          name={id}
          label={label}
          value={query}
          onChange={(text) => setQuery(text.slice(0, SEARCH_MAX_LENGTH))}
          onSelect={handleSelect}
          options={options.map((c) => ({ value: c._id, label: optionLabel(c) }))}
          filterFn={KEEP_ALL}
          loading={loading}
          disabled={disabled}
          placeholder={`Search by name, phone, email${showIts ? ', ITS' : ''} or bill no…`}
          noOptionsText={debouncedQuery ? 'No customer matches. Add a new one instead.' : 'No customers yet.'}
          error={error || searchError}
          className="flex-1"
        />
        {allowCreate && (
          <Button
            variant="secondary"
            onClick={() => setFormOpen(true)}
            disabled={disabled}
            className={`shrink-0 ${label ? 'sm:mt-6' : ''}`}
          >
            New customer
          </Button>
        )}
      </div>

      {allowCreate && formOpen && (
        <CustomerFormModal
          isOpen={formOpen}
          customer={null}
          config={config}
          onSubmit={handleCreate}
          onClose={() => setFormOpen(false)}
        />
      )}
    </div>
  );
};

export default CustomerPicker;
