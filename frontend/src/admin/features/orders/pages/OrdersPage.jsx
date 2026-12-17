import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as api from '../api/ordersApi';
import useOrderActions from '../hooks/useOrderActions';
import DeleteOrderDialog from '../components/DeleteOrderDialog';
import Table from '../../../../components/common/tables/table';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import AccessState from '../../../../components/common/AccessState';
import UsageBar from '../../../../components/common/UsageBar';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { formatZonedDate } from '../../../../utils/zonedDate';
import { formatPrice } from '../../../../utils/price';
import { ORDER_STAGES, stageOf } from '../../workAssignment/constants/workAssignment';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'amountHigh', label: 'Amount (high–low)' },
  { value: 'amountLow', label: 'Amount (low–high)' },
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

const DEFAULT_FILTERS = { search: '', searchMode: 'startsWith', status: 'all', workStage: 'all', sortBy: 'newest', fromDate: null, toDate: null };
const WORK_STAGE_OPTIONS = [{ value: 'all', label: 'Any stage' }, ...ORDER_STAGES.map((s) => ({ value: s.value, label: s.label }))];
// ?workStage=READY (e.g. from the dashboard) starts the list filtered.
const filtersFromUrl = (params) => {
  const stage = params.get('workStage');
  return ORDER_STAGES.some((s) => s.value === stage) ? { ...DEFAULT_FILTERS, workStage: stage } : DEFAULT_FILTERS;
};
const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_MAX_LENGTH = 100;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const dash = <span className="text-gray-400">—</span>;
const amountText = (value) => formatPrice(value) || '0';

const StatusBadge = ({ status }) => (
  <Badge variant={status === 'A' ? 'green' : 'gray'} dot>{status === 'A' ? 'Active' : 'Inactive'}</Badge>
);

// Name, then phone / bill number underneath.
// Where the order's work is: Work not given / In work / Ready / Delivered (+ "2/5" while partly delivered).
const WorkStageBadge = ({ row }) => {
  const stage = stageOf(row.workStage);
  const partly = row.deliveredQuantity > 0 && row.deliveredQuantity < row.totalQuantity;
  return (
    <Badge variant={stage.badge} size="sm">
      {stage.label}{partly ? ` · ${row.deliveredQuantity}/${row.totalQuantity} delivered` : ''}
    </Badge>
  );
};

const CustomerCell = ({ customer }) => {
  if (!customer?.name && !customer?.billNumber && !customer?.phoneNumber) return dash;
  const details = [customer.phoneNumber, customer.billNumber && `Bill ${customer.billNumber}`].filter(Boolean).join(' · ');
  return (
    <div className="min-w-0">
      <p className="break-words font-medium text-gray-900">{customer.name || (customer.billNumber ? `Bill ${customer.billNumber}` : '—')}</p>
      {details && customer.name && <p className="text-xs text-gray-500">{details}</p>}
    </div>
  );
};

/**
 * Orders: the list (one search bar over order number, customer name, phone
 * and bill number - starts with by default, contains optional - plus status /
 * sort / order-date range / pagination), usage against both plan limits
 * (all orders, and this month's), and per order: view (a click on the row),
 * edit, activate / deactivate, delete (asking whether cut fabric goes back
 * to stock). Write actions are hidden when the backend reports canWrite:
 * false or the user lacks the permission.
 *
 * @param {string} props.basePath - this page's URL; the order screens live under it
 */
const OrdersPage = ({ basePath }) => {
  const access = useModuleAccess('ORDERS');
  const workAccess = useModuleAccess('WORK_ASSIGNMENT');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => filtersFromUrl(searchParams));
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ orders: [], pagination: null, usage: null, stockTracked: false, canWrite: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const actions = useOrderActions({ onDone: reload });
  const canView = access.can('view');

  // Debounced search -> filters (and back to page 1).
  useEffect(() => {
    const handle = setTimeout(() => {
      setFilters((prev) => (prev.search === searchInput.trim() ? prev : { ...prev, search: searchInput.trim() }));
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [searchInput]);

  useEffect(() => {
    if (!canView) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    api
      .getOrders(
        {
          page,
          limit: pageSize,
          search: filters.search,
          searchMode: filters.search ? filters.searchMode : undefined,
          status: filters.status,
          workStage: filters.workStage,
          sortBy: filters.sortBy,
          fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
          toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
        },
        controller.signal
      )
      .then((result) => {
        // The last row of a later page was deleted - step back a page.
        if (result.orders.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load orders.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [canView, page, pageSize, filters, reloadKey]);

  if (!canView) {
    return (
      <AccessState
        variant="denied"
        description="You do not have permission to view orders. Please contact your administrator."
        className="max-w-3xl mx-auto p-6"
      />
    );
  }

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const hasActiveFilters = searchInput.trim() !== '' || filters.status !== 'all' || filters.workStage !== 'all' || filters.fromDate || filters.toDate;
  const { usage, canWrite, pagination, stockTracked } = data;
  // canWrite: the vendor may change orders at all; access: what this user may do.
  const canCreate = canWrite && access.can('create');
  const canEdit = canWrite && access.can('edit');
  const canChangeStatus = canWrite && access.can('changeStatus');
  const canDelete = canWrite && access.can('delete');
  const limitReason = (() => {
    if (!usage) return '';
    if (usage.total.limit !== null && usage.total.remaining === 0) return 'Order limit reached';
    if (usage.month.limit !== null && usage.month.remaining === 0) return "This month's order limit reached";
    return '';
  })();

  const orderUrl = (row, suffix = '') => `${basePath}/${encodeURIComponent(row._id)}${suffix}`;
  const openOrder = (row) => navigate(orderUrl(row));
  const isBusy = (row) => actions.busyId === row._id;

  const columns = [
    { key: 'customer', label: 'Customer', render: (row) => <CustomerCell customer={row.customer} /> },
    { key: 'orderNumber', label: 'Order No.', width: '130px', render: (row) => <span className="font-mono text-gray-700">{row.orderNumber}</span> },
    { key: 'orderDate', label: 'Order date', width: '130px', render: (row) => formatZonedDate(row.orderDate) },
    { key: 'totalQuantity', label: 'Total qty', width: '100px', align: 'right', render: (row) => <span className="tabular-nums">{row.totalQuantity}</span> },
    { key: 'totalAmount', label: 'Total amount', width: '140px', align: 'right', render: (row) => <span className="font-medium tabular-nums text-gray-900">{amountText(row.totalAmount)}</span> },
    { key: 'status', label: 'Status', width: '110px', render: (row) => <StatusBadge status={row.status} /> },
    { key: 'workStage', label: 'Work', width: '130px', render: (row) => <WorkStageBadge row={row} /> },
  ];

  const rowActions = [
    { label: 'View', variant: 'ghost', onClick: openOrder },
    workAccess.can('view') && { label: 'Work & delivery', variant: 'ghost', onClick: (row) => navigate(orderUrl(row, '/work')) },
    canEdit && { label: 'Edit', variant: 'secondary', onClick: (row) => navigate(orderUrl(row, '/edit')), disabled: isBusy },
    canChangeStatus && {
      label: 'Deactivate',
      variant: 'ghost',
      show: (row) => row.status === 'A',
      disabled: isBusy,
      onClick: (row) => actions.changeStatus(row, 'I'),
    },
    canChangeStatus && {
      label: 'Activate',
      variant: 'ghost',
      show: (row) => row.status === 'I',
      disabled: isBusy,
      onClick: (row) => actions.changeStatus(row, 'A'),
    },
    canDelete && { label: 'Delete', variant: 'danger', onClick: actions.requestDelete, disabled: isBusy },
  ].filter(Boolean);

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-gray-900">Orders</h1>
          <p className="text-sm text-gray-500">Every order taken - open one to see it in full.</p>
        </div>
        {canCreate && (
          <Button
            onClick={() => navigate(`${basePath}/new`)}
            disabled={!!limitReason}
            title={limitReason || undefined}
            className="w-full sm:w-auto"
          >
            New order
          </Button>
        )}
      </div>

      {usage && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <UsageBar usage={usage.total} singular="order" plural="orders" />
          <UsageBar usage={usage.month} singular="order" plural="orders" context="taken this month" />
        </div>
      )}

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Orders is read-only for your account.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="order-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="order-search"
              type="search"
              value={searchInput}
              maxLength={SEARCH_MAX_LENGTH}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by order no., customer name, phone or bill no…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="Match" options={SEARCH_MODE_OPTIONS} value={filters.searchMode} onChange={(v) => updateFilter('searchMode', v || 'startsWith')} />
          <Dropdown label="Status" options={STATUS_OPTIONS} value={filters.status} onChange={(v) => updateFilter('status', v || 'all')} />
          <Dropdown label="Work stage" options={WORK_STAGE_OPTIONS} value={filters.workStage} onChange={(v) => updateFilter('workStage', v || 'all')} />
          <Dropdown label="Sort by" options={SORT_OPTIONS} value={filters.sortBy} onChange={(v) => updateFilter('sortBy', v || 'newest')} />
          <DatePicker
            label="Order date from"
            value={filters.fromDate || undefined}
            maxDate={filters.toDate || undefined}
            onChange={(date) => updateFilter('fromDate', date)}
          />
          <DatePicker
            label="Order date to"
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
            title="Could not load orders"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.orders}
            keyField="_id"
            actions={rowActions}
            onRowClick={openOrder}
            hoverable
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No orders match your filters' : 'No orders yet'}
                description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Take your first order.' : ''}
              />
            )}
            renderMobileCard={(row) => (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <OrderCustomerLabel
                    layout="stacked"
                    size="md"
                    name={row.customer?.name}
                    phone={row.customer?.phoneNumber}
                    orderNumber={row.orderNumber}
                  />
                  <span className="flex shrink-0 flex-wrap justify-end gap-1">
                    <WorkStageBadge row={row} />
                    <StatusBadge status={row.status} />
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-gray-600">
                  <span>{formatZonedDate(row.orderDate)}</span>
                  <span>
                    Qty <span className="tabular-nums text-gray-900">{row.totalQuantity}</span>
                    {' · '}
                    <span className="font-semibold tabular-nums text-gray-900">{amountText(row.totalAmount)}</span>
                  </span>
                </div>
              </div>
            )}
            caption="Orders"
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

      <DeleteOrderDialog
        order={actions.pendingDelete}
        stockTracked={stockTracked}
        busy={actions.deleting}
        onConfirm={actions.confirmDelete}
        onCancel={actions.cancelDelete}
      />
    </div>
  );
};

export default OrdersPage;
