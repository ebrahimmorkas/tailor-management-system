import { useCallback, useEffect, useState } from 'react';
import * as customersApi from '../api/customersApi';
import CustomerUsageBar from '../components/CustomerUsageBar';
import CustomerFormModal from '../components/CustomerFormModal';
import Table from '../../../../components/common/tables/table';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Modal from '../../../../components/common/Modal/Modal';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import CustomerMeasurementsModal from '../../customerMeasurements/components/CustomerMeasurementsModal';
import { formatZonedDate } from '../../../../utils/zonedDate';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'nameAsc', label: 'Name (A–Z)' },
  { value: 'nameDesc', label: 'Name (Z–A)' },
  { value: 'recentlyUpdated', label: 'Recently updated' },
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'A', label: 'Active' },
  { value: 'I', label: 'Inactive' },
];

const SEARCH_MODE_OPTIONS = [
  { value: 'startsWith', label: 'Starts with' },
  { value: 'contains', label: 'Contains' },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));

const DEFAULT_FILTERS = { search: '', searchMode: 'startsWith', status: 'all', sortBy: 'newest', fromDate: null, toDate: null };
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_MAX_LENGTH = 254;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const dash = (value) => value || <span className="text-gray-400">—</span>;
const labelOf = (row) => row.name || `Bill ${row.billNumber}`;

/**
 * Customers: list (one search bar matched against every field - starts with
 * by default, contains optional - plus status / sort / created-date range /
 * pagination), usage bar against the plan limit, add / edit / activate /
 * deactivate / delete. Write actions are hidden when the backend reports
 * canWrite: false. The ITS column/field exists only when the backend's
 * config.displayITSNumberField is on.
 */
const CustomersPage = () => {
  const access = useModuleAccess('CUSTOMERS');
  // Saved measurements open from a customer's row (Customer Measurements 'view').
  const canSeeMeasurements = useModuleAccess('CUSTOMER_MEASUREMENTS').can('view');
  const [measurementsOf, setMeasurementsOf] = useState(null);
  const toast = useToast();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ customers: [], pagination: null, usage: null, config: null, canWrite: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [formState, setFormState] = useState({ open: false, customer: null });
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);

  // Debounced search -> filters (and back to page 1).
  useEffect(() => {
    const handle = setTimeout(() => {
      setFilters((prev) => (prev.search === searchInput.trim() ? prev : { ...prev, search: searchInput.trim() }));
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [searchInput]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');

    customersApi
      .getCustomers(
        {
          page,
          limit: pageSize,
          search: filters.search,
          searchMode: filters.search ? filters.searchMode : undefined,
          status: filters.status,
          sortBy: filters.sortBy,
          fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
          toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
        },
        controller.signal
      )
      .then((result) => {
        // The last row of a later page was deleted - step back a page.
        if (result.customers.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load customers.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [page, pageSize, filters, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const hasActiveFilters = searchInput.trim() !== '' || filters.status !== 'all' || filters.fromDate || filters.toDate;
  const { usage, canWrite, pagination, config } = data;
  // canWrite: the vendor may write at all; access: what this user may do.
  const canCreate = canWrite && access.can('create');
  const canEdit = canWrite && access.can('edit');
  const canChangeStatus = canWrite && access.can('changeStatus');
  const canDelete = canWrite && access.can('delete');
  const showIts = !!config?.displayITSNumberField;
  const limitReached = usage && usage.limit !== null && usage.remaining === 0;

  const handleSave = async (body) => {
    try {
      if (formState.customer) {
        await customersApi.updateCustomer(formState.customer._id, body);
        toast.success('Customer updated.');
      } else {
        const created = await customersApi.createCustomer(body);
        toast.success(`Customer added - Bill No. ${created.billNumber}.`);
      }
      setFormState({ open: false, customer: null });
      reload();
      return { success: true };
    } catch (err) {
      const fieldErrors = {};
      (err.errors || []).forEach((e) => {
        if (e.field && !fieldErrors[e.field]) fieldErrors[e.field] = e.message;
      });
      return { success: false, message: err.message, fieldErrors };
    }
  };

  const runRowAction = async (row, action, successMessage) => {
    setBusyId(row._id);
    try {
      await action(row._id);
      toast.success(successMessage);
      reload();
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    const row = pendingDelete;
    setPendingDelete(null);
    if (row) await runRowAction(row, customersApi.deleteCustomer, `"${labelOf(row)}" deleted.`);
  };

  const columns = [
    { key: 'billNumber', label: 'Bill No.', width: '110px', render: (row) => <span className="font-mono text-gray-900">{row.billNumber}</span> },
    { key: 'name', label: 'Name', render: (row) => <span className="font-medium text-gray-900 break-words">{dash(row.name)}</span> },
    { key: 'phoneNumber', label: 'Phone', width: '120px', render: (row) => dash(row.phoneNumber) },
    { key: 'whatsappNumber', label: 'WhatsApp', width: '120px', render: (row) => dash(row.whatsappNumber) },
    { key: 'email', label: 'Email', render: (row) => <span className="break-all">{dash(row.email)}</span> },
    ...(showIts ? [{ key: 'itsNumber', label: 'ITS No.', width: '100px', render: (row) => dash(row.itsNumber) }] : []),
    {
      key: 'status',
      label: 'Status',
      width: '110px',
      render: (row) => (
        <Badge variant={row.status === 'A' ? 'green' : 'gray'} dot>
          {row.status === 'A' ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    { key: 'createdAt', label: 'Created', width: '120px', render: (row) => formatZonedDate(row.createdAt) },
  ];

  const actions = [
    canSeeMeasurements && { label: 'Measurements', variant: 'ghost', onClick: (row) => setMeasurementsOf(row) },
    canEdit && { label: 'Edit', variant: 'secondary', onClick: (row) => setFormState({ open: true, customer: row }), disabled: (row) => busyId === row._id },
    canChangeStatus && {
      label: 'Deactivate',
      variant: 'ghost',
      show: (row) => row.status === 'A',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, customersApi.deactivateCustomer, `"${labelOf(row)}" marked inactive.`),
    },
    canChangeStatus && {
      label: 'Activate',
      variant: 'ghost',
      show: (row) => row.status === 'I',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, customersApi.activateCustomer, `"${labelOf(row)}" marked active.`),
    },
    canDelete && { label: 'Delete', variant: 'danger', onClick: (row) => setPendingDelete(row), disabled: (row) => busyId === row._id },
  ].filter(Boolean);

  const searchPlaceholder = `Search by name, phone, WhatsApp, email${showIts ? ', ITS' : ''} or bill no…`;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Customers</h1>
          <p className="text-sm text-gray-500">Your customers and their bill numbers.</p>
        </div>
        {canCreate && (
          <Button
            onClick={() => setFormState({ open: true, customer: null })}
            disabled={!!limitReached || !config}
            title={limitReached ? 'Customer limit reached' : undefined}
          >
            Add customer
          </Button>
        )}
      </div>

      <CustomerUsageBar usage={usage} />

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Customers is read-only for your account.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="customer-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="customer-search"
              type="search"
              value={searchInput}
              maxLength={SEARCH_MAX_LENGTH}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="Match" options={SEARCH_MODE_OPTIONS} value={filters.searchMode} onChange={(v) => updateFilter('searchMode', v || 'startsWith')} />
          <Dropdown label="Status" options={STATUS_OPTIONS} value={filters.status} onChange={(v) => updateFilter('status', v || 'all')} />
          <Dropdown label="Sort by" options={SORT_OPTIONS} value={filters.sortBy} onChange={(v) => updateFilter('sortBy', v || 'newest')} />
          <DatePicker
            label="Created from"
            value={filters.fromDate || undefined}
            maxDate={filters.toDate || undefined}
            onChange={(date) => updateFilter('fromDate', date)}
          />
          <DatePicker
            label="Created to"
            value={filters.toDate || undefined}
            minDate={filters.fromDate || undefined}
            onChange={(date) => updateFilter('toDate', date)}
          />
          <div className="flex items-end">
            <Button variant="outline" onClick={clearFilters} disabled={!hasActiveFilters} fullWidth>
              Clear filters
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState
            title="Could not load customers"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.customers}
            keyField="_id"
            actions={actions}
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No customers match your filters' : 'No customers yet'}
                description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Add your first customer.' : ''}
              />
            )}
            caption="Customers"
          />
        )}

        {pagination && pagination.total > 0 && !loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3">
            <span className="text-sm text-gray-500">
              {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Dropdown
                size="sm"
                options={PAGE_SIZE_OPTIONS}
                value={String(pageSize)}
                onChange={(v) => {
                  setPageSize(Number(v) || 10);
                  setPage(1);
                }}
              />
              <Pagination currentPage={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} size="sm" />
            </div>
          </div>
        )}
      </div>

      {formState.open && config && (
        <CustomerFormModal
          isOpen
          customer={formState.customer}
          config={config}
          onSubmit={handleSave}
          onClose={() => setFormState({ open: false, customer: null })}
        />
      )}

      <Modal
        isOpen={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Delete customer"
        size="sm"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>Delete</Button>
          </div>
        )}
      >
        <p className="text-sm text-gray-700">
          Delete <span className="font-semibold">“{pendingDelete ? labelOf(pendingDelete) : ''}”</span>? Bill No.{' '}
          <span className="font-mono">{pendingDelete?.billNumber}</span> can never be used again.
        </p>
      </Modal>

      {measurementsOf && <CustomerMeasurementsModal customer={measurementsOf} onClose={() => setMeasurementsOf(null)} />}
    </div>
  );
};

export default CustomersPage;
