import { useCallback, useEffect, useState } from 'react';
import * as workApi from '../api/workMasterApi';
import WorkFormModal from '../components/WorkFormModal';
import { WORK_LOCATION_OPTIONS, WORK_LOCATION_BADGE, workLocationLabel } from '../constants/workLocation';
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
import AffectedRecordsNotice from '../../../../components/common/AffectedRecordsNotice';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { formatZonedDate } from '../../../../utils/zonedDate';

const SORT_OPTIONS = [
  { value: 'precedence', label: 'Your order' },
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

const LOCATION_FILTER_OPTIONS = [{ value: 'all', label: 'In House & Out House' }, ...WORK_LOCATION_OPTIONS];

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));

const DEFAULT_FILTERS = { search: '', status: 'all', workLocation: 'all', sortBy: 'precedence', fromDate: null, toDate: null };
const SEARCH_DEBOUNCE_MS = 300;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

// The two confirmations that first look up who has the work.
const CONFIRM = {
  deactivate: {
    title: 'Deactivate work',
    button: 'Deactivate',
    busyText: 'Deactivating…',
    variant: 'primary',
    intro: (row) => (
      <>Deactivate <span className="font-semibold">“{row.name}”</span>? It can no longer be given to users until you activate it again.</>
    ),
    consequence: 'keep it, shown as inactive.',
    tone: 'warning',
  },
  delete: {
    title: 'Delete work',
    button: 'Delete',
    busyText: 'Deleting…',
    variant: 'danger',
    intro: (row) => (
      <>Delete <span className="font-semibold">“{row.name}”</span>? This frees one slot of your work limit, its name can be used again, and the works below it move up one place.</>
    ),
    consequence: 'will lose it - it is removed from them.',
    tone: 'danger',
  },
};

/**
 * Work Master: the works this vendor does on a garment (name, description,
 * In House / Out House). List (server-side search / status / location /
 * sort / created-date range / pagination), usage against the plan limit,
 * add / edit / move / activate / deactivate / delete. Deactivate and delete
 * first show which users have the work (users keep an inactive one; a
 * deleted one is removed from them). Write actions are hidden when the
 * backend reports canWrite: false (read only).
 */
const WorkMasterPage = () => {
  const access = useModuleAccess('WORK_MASTER');
  const toast = useToast();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ works: [], pagination: null, usage: null, canWrite: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [formState, setFormState] = useState({ open: false, work: null });
  // { type: 'deactivate'|'delete', row, info?, loading, error? } while a confirmation is open.
  const [pendingAction, setPendingAction] = useState(null);
  const [confirming, setConfirming] = useState(false);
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

    workApi
      .getWorks(
        {
          page,
          limit: pageSize,
          search: filters.search,
          status: filters.status,
          workLocation: filters.workLocation,
          sortBy: filters.sortBy,
          fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
          toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
        },
        controller.signal
      )
      .then((result) => {
        // The last row of a later page was deleted - step back a page.
        if (result.works.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load works.');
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

  const hasActiveFilters = searchInput.trim() !== '' || filters.status !== 'all' || filters.workLocation !== 'all'
    || filters.fromDate || filters.toDate;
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

  const handleSave = async (values) => {
    try {
      if (formState.work) {
        await workApi.updateWork(formState.work._id, values);
        toast.success('Work updated.');
      } else {
        await workApi.createWork(values);
        toast.success('Work added.');
      }
      setFormState({ open: false, work: null });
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

  // Opens the confirmation and looks up who has the work.
  const askConfirm = (type, row) => {
    setPendingAction({ type, row, loading: true });
    workApi
      .getWorkUsers(row._id)
      .then((info) => setPendingAction((prev) => (prev?.row._id === row._id ? { ...prev, info, loading: false } : prev)))
      .catch((err) => setPendingAction((prev) => (prev?.row._id === row._id
        ? { ...prev, loading: false, error: err.message || 'unknown error' }
        : prev)));
  };

  const closeConfirm = () => {
    if (!confirming) setPendingAction(null);
  };

  const runConfirmed = async () => {
    if (!pendingAction) return;
    const { type, row } = pendingAction;
    setConfirming(true);
    try {
      if (type === 'delete') {
        const result = await workApi.deleteWork(row._id);
        toast.success(result?.affectedUsers > 0
          ? `"${row.name}" deleted and removed from ${result.affectedUsers} user(s).`
          : `"${row.name}" deleted.`);
      } else {
        const result = await workApi.deactivateWork(row._id);
        toast.success(result?.affectedUsers > 0
          ? `"${row.name}" marked inactive - ${result.affectedUsers} user(s) keep it.`
          : `"${row.name}" marked inactive.`);
      }
      setPendingAction(null);
      reload();
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setConfirming(false);
    }
  };

  const columns = [
    { key: 'precedence', label: '#', width: '56px', render: (row) => <span className="text-gray-500">{row.precedence}</span> },
    {
      key: 'name',
      label: 'Work',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-gray-900 break-words">{row.name}</p>
          {row.description && <p className="text-xs text-gray-500 break-words">{row.description}</p>}
        </div>
      ),
    },
    {
      key: 'workLocation',
      label: 'In / Out House',
      width: '140px',
      render: (row) => (
        <Badge variant={WORK_LOCATION_BADGE[row.workLocation] || 'gray'}>{workLocationLabel(row.workLocation)}</Badge>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      width: '120px',
      render: (row) => (
        <Badge variant={row.status === 'A' ? 'green' : 'gray'} dot>
          {row.status === 'A' ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    { key: 'createdAt', label: 'Created', width: '140px', render: (row) => formatZonedDate(row.createdAt) },
    { key: 'updatedAt', label: 'Updated', width: '140px', render: (row) => formatZonedDate(row.updatedAt) },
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
          onMove={(direction) => runRowAction(row, (rowId) => workApi.moveWork(rowId, direction))}
        />
      ),
    });
  }

  const actions = [
    canEdit && { label: 'Edit', variant: 'secondary', onClick: (row) => setFormState({ open: true, work: row }), disabled: (row) => busyId === row._id },
    canChangeStatus && {
      label: 'Deactivate',
      variant: 'ghost',
      show: (row) => row.status === 'A',
      disabled: (row) => busyId === row._id,
      onClick: (row) => askConfirm('deactivate', row),
    },
    canChangeStatus && {
      label: 'Activate',
      variant: 'ghost',
      show: (row) => row.status === 'I',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, workApi.activateWork, `"${row.name}" marked active.`),
    },
    canDelete && { label: 'Delete', variant: 'danger', onClick: (row) => askConfirm('delete', row), disabled: (row) => busyId === row._id },
  ].filter(Boolean);

  const confirm = pendingAction ? CONFIRM[pendingAction.type] : null;
  // A work in a flow or with open assignments cannot be deleted (the server refuses too).
  const deleteBlockers = (() => {
    const info = pendingAction?.type === 'delete' ? pendingAction.info : null;
    if (!info) return [];
    const found = [];
    if (info.flowCount > 0) {
      const names = (info.flows || []).map((flow) => `"${flow.name}"`).join(', ');
      found.push(`It is a step in ${info.flowCount} flow(s)${names ? `: ${names}` : ''}. Remove it from those flows in Flow Master first.`);
    }
    if (info.openWorkCount > 0) {
      found.push(`${info.openWorkCount} piece(s) of work for it are still open. Finish or cancel them in Work Assignment first.`);
    }
    return found;
  })();

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-gray-900">Work Master</h1>
          <p className="text-sm text-gray-500">The works done on a garment, and whether each is done In House or Out House.</p>
        </div>
        {canCreate && (
          <Button
            onClick={() => setFormState({ open: true, work: null })}
            disabled={!!limitReached}
            title={limitReached ? 'Work limit reached' : undefined}
          >
            Add work
          </Button>
        )}
      </div>

      <UsageBar usage={usage} singular="work" plural="works" />

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Work Master is read-only for your account.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="work-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="work-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="In / Out House" options={LOCATION_FILTER_OPTIONS} value={filters.workLocation} onChange={(v) => updateFilter('workLocation', v || 'all')} />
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
          <div className="flex items-end">
            <Button variant="outline" onClick={clearFilters} disabled={!hasActiveFilters} fullWidth>
              Clear filters
            </Button>
          </div>
        </div>
        {mayReorder && !canReorder && (
          <p className="text-xs text-gray-500">To move works up or down, sort by “Your order” and clear the filters.</p>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState
            title="Could not load works"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.works}
            keyField="_id"
            actions={actions}
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No work matches your filters' : 'No works yet'}
                description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Add your first work, e.g. Cutting.' : ''}
              />
            )}
            caption="Works"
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

      {formState.open && (
        <WorkFormModal
          canSetPrecedence={mayReorder}
          key={formState.work?._id || 'new'}
          work={formState.work}
          total={usage?.used ?? 0}
          onSubmit={handleSave}
          onClose={() => setFormState({ open: false, work: null })}
        />
      )}

      <Modal
        isOpen={!!pendingAction}
        onClose={confirming ? undefined : closeConfirm}
        title={confirm?.title}
        size="md"
        footer={(
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={closeConfirm} disabled={confirming}>Cancel</Button>
            <Button
              variant={confirm?.variant}
              onClick={runConfirmed}
              loading={confirming}
              loadingText={confirm?.busyText}
              disabled={pendingAction?.loading || deleteBlockers.length > 0}
            >
              {confirm?.button}
            </Button>
          </div>
        )}
      >
        {pendingAction && (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">{confirm.intro(pendingAction.row)}</p>
            <AffectedRecordsNotice
              loading={pendingAction.loading}
              loadingText="Checking which users have this work…"
              error={pendingAction.error}
              errorText="Could not check which users have this work"
              count={pendingAction.info?.userCount ?? null}
              names={(pendingAction.info?.users || []).map((user) => user.name)}
              singular="user has this work and"
              plural="users have this work and"
              consequence={confirm.consequence}
              emptyText="No users have this work right now."
              tone={confirm.tone}
            />
            {deleteBlockers.length > 0 && (
              <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                <p className="font-medium">This work cannot be deleted yet.</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {deleteBlockers.map((text) => <li key={text}>{text}</li>)}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default WorkMasterPage;
