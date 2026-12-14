import { useCallback, useEffect, useState } from 'react';
import * as flowApi from '../api/flowMasterApi';
import FlowFormModal from '../components/FlowFormModal';
import FlowViewModal from '../components/FlowViewModal';
import UsageBar from '../../../../components/common/UsageBar';
import Table from '../../../../components/common/tables/table';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Modal from '../../../../components/common/Modal/Modal';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import MoveButtons from '../../../../components/common/MoveButtons';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { formatZonedDate } from '../../../../utils/zonedDate';

const SORT_OPTIONS = [
  { value: 'precedence', label: 'Your order' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'nameAsc', label: 'Name (A–Z)' },
  { value: 'nameDesc', label: 'Name (Z–A)' },
  { value: 'codeAsc', label: 'Code (A–Z)' },
  { value: 'codeDesc', label: 'Code (Z–A)' },
  { value: 'recentlyUpdated', label: 'Recently updated' },
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'A', label: 'Active' },
  { value: 'I', label: 'Inactive' },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));

const DEFAULT_FILTERS = { search: '', status: 'all', sortBy: 'precedence', fromDate: null, toDate: null };
const SEARCH_DEBOUNCE_MS = 300;
// Steps shown inline in the table before "+N more".
const INLINE_STEPS = 4;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

// "Cutting → Embroidery → Makkhi +2 more" - opens the full flow.
const StepsPath = ({ flow, onOpen }) => {
  const shown = flow.steps.slice(0, INLINE_STEPS);
  const hidden = flow.steps.length - shown.length;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex max-w-full flex-wrap items-center gap-x-1 gap-y-1 rounded-md text-left text-sm text-gray-700 hover:text-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
      title="View all steps"
      aria-label={`View the ${flow.steps.length} steps of ${flow.name}`}
    >
      {shown.map((step, index) => (
        <span key={`${index}-${step.name}`} className="inline-flex items-center gap-1">
          {index > 0 && <span className="text-gray-400" aria-hidden="true">→</span>}
          <span
            className={`rounded px-1.5 py-0.5 break-words ${step.linked && step.workStatus !== 'D' ? 'bg-gray-100' : 'bg-amber-100 text-amber-800'}`}
            title={step.linked && step.workStatus !== 'D' ? undefined : 'Not linked to a work - edit the flow'}
          >
            {step.name}
          </span>
        </span>
      ))}
      {hidden > 0 && <span className="text-xs font-medium text-blue-600">+{hidden} more</span>}
    </button>
  );
};

/**
 * Flow Master: the vendor's named order flows ("Test flow": Cutting ->
 * Embroidery -> ...), each with its steps typed in order. One flow is the
 * default. List (server-side search on name, code and step names / status /
 * sort / created-date range / pagination), usage against the plan limit,
 * create / view / edit / set default / move / activate / deactivate /
 * delete. Write actions are hidden when the backend reports canWrite: false
 * (vendor's feature switched off - read only).
 */
const FlowMasterPage = () => {
  const access = useModuleAccess('FLOW_MASTER');
  const toast = useToast();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ flows: [], pagination: null, usage: null, canWrite: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [formState, setFormState] = useState({ open: false, flow: null });
  const [viewing, setViewing] = useState(null);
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

    flowApi
      .getFlows(
        {
          page,
          limit: pageSize,
          search: filters.search,
          status: filters.status,
          sortBy: filters.sortBy,
          fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
          toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
        },
        controller.signal
      )
      .then((result) => {
        // The last row of a later page was deleted - step back a page.
        if (result.flows.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load the flows.');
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
  const { usage, canWrite, pagination } = data;
  const limitReached = usage && usage.limit !== null && usage.remaining === 0;
  // canWrite: the vendor may write at all; access: what this user may do.
  const canCreate = canWrite && access.can('create');
  const canEdit = canWrite && access.can('edit');
  const canChangeStatus = canWrite && access.can('changeStatus');
  const canDelete = canWrite && access.can('delete');
  const mayReorder = canWrite && access.can('reorder');
  // Arrows only when the vendor sees the true order: every row, in precedence order.
  const canReorder = mayReorder && filters.sortBy === 'precedence' && !hasActiveFilters;

  const openEdit = (flow) => {
    setViewing(null);
    setFormState({ open: true, flow });
  };

  const handleSave = async (values) => {
    try {
      if (formState.flow) {
        await flowApi.updateFlow(formState.flow._id, values);
        toast.success('Flow updated.');
      } else {
        await flowApi.createFlow(values);
        toast.success('Flow created.');
      }
      setFormState({ open: false, flow: null });
      reload();
      return { success: true };
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field, e.message]));
      return { success: false, message: err.message, fieldErrors };
    }
  };

  const runRowAction = async (row, action, successMessage) => {
    setBusyId(row._id);
    try {
      await action(row._id);
      if (successMessage) toast.success(successMessage);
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
    if (row) await runRowAction(row, flowApi.deleteFlow, `"${row.name}" deleted.`);
  };

  const columns = [
    { key: 'precedence', label: '#', width: '56px', render: (row) => <span className="text-gray-500">{row.precedence}</span> },
    {
      key: 'name',
      label: 'Flow',
      render: (row) => (
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-medium text-gray-900 break-words">{row.name}</p>
            {row.isDefault && <Badge variant="blue" size="sm">Default</Badge>}
          </div>
          {row.description && <p className="text-xs text-gray-500 break-words">{row.description}</p>}
        </div>
      ),
    },
    { key: 'code', label: 'Code', width: '120px', render: (row) => <span className="font-mono text-sm text-gray-700 break-all">{row.code}</span> },
    { key: 'steps', label: 'Steps', render: (row) => <StepsPath flow={row} onOpen={() => setViewing(row)} /> },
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
    { key: 'updatedAt', label: 'Updated', width: '130px', render: (row) => formatZonedDate(row.updatedAt) },
  ];
  if (canReorder) {
    columns.push({
      key: 'order',
      label: 'Order',
      width: '90px',
      render: (row) => (
        <MoveButtons
          itemLabel={row.name}
          isFirst={row.precedence === 1}
          isLast={row.precedence === pagination?.total}
          disabled={busyId === row._id}
          onMove={(direction) => runRowAction(row, (rowId) => flowApi.moveFlow(rowId, direction))}
        />
      ),
    });
  }

  const actions = [
    { label: 'View', variant: 'ghost', onClick: (row) => setViewing(row) },
    canEdit && { label: 'Edit', variant: 'secondary', onClick: openEdit, disabled: (row) => busyId === row._id },
    canEdit && {
      label: 'Set as default',
      variant: 'ghost',
      show: (row) => row.status === 'A' && !row.isDefault,
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, flowApi.setDefaultFlow, `"${row.name}" is now the default flow.`),
    },
    canChangeStatus && {
      label: 'Deactivate',
      variant: 'ghost',
      show: (row) => row.status === 'A',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, flowApi.deactivateFlow, `"${row.name}" marked inactive.`),
    },
    canChangeStatus && {
      label: 'Activate',
      variant: 'ghost',
      show: (row) => row.status === 'I',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, flowApi.activateFlow, `"${row.name}" marked active.`),
    },
    canDelete && { label: 'Delete', variant: 'danger', onClick: (row) => setPendingDelete(row), disabled: (row) => busyId === row._id },
  ].filter(Boolean);

  return (
    <div className="max-w-6xl mx-auto p-3 sm:p-6 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-gray-900">Flow Master</h1>
          <p className="text-sm text-gray-500">Your order flows: the steps an order goes through, from one shop to the next.</p>
        </div>
        {canCreate && (
          <Button
            className="w-full sm:w-auto"
            onClick={() => setFormState({ open: true, flow: null })}
            disabled={!!limitReached}
            title={limitReached ? 'Flow limit reached' : undefined}
          >
            Create flow
          </Button>
        )}
      </div>

      <UsageBar usage={usage} singular="flow" plural="flows" />

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Flow Master is read-only for your account.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="flow-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="flow-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by flow name, code or step…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="Status" options={STATUS_OPTIONS} value={filters.status} onChange={(v) => updateFilter('status', v || 'all')} />
          <Dropdown label="Sort by" options={SORT_OPTIONS} value={filters.sortBy} onChange={(v) => updateFilter('sortBy', v || 'precedence')} />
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
          <div className="flex items-end sm:col-span-2 lg:col-span-1">
            <Button variant="outline" onClick={clearFilters} disabled={!hasActiveFilters} fullWidth>
              Clear filters
            </Button>
          </div>
        </div>
        {mayReorder && !canReorder && (
          <p className="text-xs text-gray-500">To move flows up or down, sort by “Your order” and clear the filters.</p>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState
            title="Could not load the flows"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.flows}
            keyField="_id"
            actions={actions}
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No flow matches your filters' : 'No flows yet'}
                description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Create your first flow and add its steps, e.g. Cutting → Embroidery → Makkhi.' : ''}
              />
            )}
            caption="Flows"
          />
        )}

        {pagination && pagination.total > 0 && !loadError && (
          <div className="flex flex-col gap-3 border-t border-gray-100 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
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

      {formState.open && (
        <FlowFormModal
          key={formState.flow?._id || 'new'}
          canSetPrecedence={mayReorder}
          flow={formState.flow}
          total={usage?.used ?? 0}
          maxSteps={usage?.maxStepsPerFlow}
          onSubmit={handleSave}
          onClose={() => setFormState({ open: false, flow: null })}
        />
      )}

      {viewing && (
        <FlowViewModal
          flow={viewing}
          onClose={() => setViewing(null)}
          onEdit={canEdit ? () => openEdit(viewing) : undefined}
        />
      )}

      <Modal
        isOpen={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Delete flow"
        size="sm"
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>Delete</Button>
          </div>
        )}
      >
        <p className="text-sm text-gray-700">
          Delete <span className="font-semibold">“{pendingDelete?.name}”</span> ({pendingDelete?.code}) and its {pendingDelete?.steps.length} step(s)?
          This frees one slot of your flow limit, its name and code can be used again, and the flows below it move up one place.
          {pendingDelete?.isDefault && ' It is your default flow - mark another flow as default first.'}
        </p>
      </Modal>
    </div>
  );
};

export default FlowMasterPage;
