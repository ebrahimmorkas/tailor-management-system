import { useCallback, useEffect, useState } from 'react';
import * as embroideryApi from '../api/embroideryMasterApi';
import EmbroideryFormModal from '../components/EmbroideryFormModal';
import { EMBROIDERY_TYPE_OPTIONS, EMBROIDERY_TYPE_BADGE, embroideryTypeLabel, nameWithType } from '../constants/embroideryType';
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
import ImageGalleryModal from '../../../../components/common/ImageGalleryModal';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { formatZonedDate } from '../../../../utils/zonedDate';
import { formatPrice } from '../../../../utils/price';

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

const TYPE_OPTIONS = [{ value: 'all', label: 'All types' }, ...EMBROIDERY_TYPE_OPTIONS];

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));

const DEFAULT_FILTERS = { search: '', status: 'all', embroideryType: 'all', sortBy: 'precedence', fromDate: null, toDate: null };
const SEARCH_DEBOUNCE_MS = 300;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

/**
 * Embroidery Master: the embroidery designs this vendor offers (name, hand or
 * machine, code, description). List (server-side search on name + code / status / sort /
 * created-date range / pagination), usage against the plan limit, add / edit
 * / move / activate / deactivate / delete. Write actions are hidden when the
 * backend reports canWrite: false (vendor's feature switched off - read only).
 */
const EmbroideryMasterPage = () => {
  const access = useModuleAccess('EMBROIDERY_MASTER');
  const toast = useToast();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ embroideries: [], pagination: null, usage: null, canWrite: false, imageRules: null });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [formState, setFormState] = useState({ open: false, embroidery: null });
  const [pendingDelete, setPendingDelete] = useState(null);
  // The row whose images are shown full size.
  const [preview, setPreview] = useState(null);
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

    embroideryApi
      .getEmbroideries(
        {
          page,
          limit: pageSize,
          search: filters.search,
          status: filters.status,
          embroideryType: filters.embroideryType,
          sortBy: filters.sortBy,
          fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
          toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
        },
        controller.signal
      )
      .then((result) => {
        // The last row of a later page was deleted - step back a page.
        if (result.embroideries.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load embroidery.');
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

  const hasActiveFilters = searchInput.trim() !== '' || filters.status !== 'all' || filters.embroideryType !== 'all' || filters.fromDate || filters.toDate;
  const { usage, canWrite, pagination } = data;
  const limitReached = usage && usage.limit !== null && usage.remaining === 0;
  // Arrows only when the vendor sees the true order: every row, in precedence order.
  // canWrite: the vendor may write at all; access: what this user may do.
  const canCreate = canWrite && access.can('create');
  const canEdit = canWrite && access.can('edit');
  const canChangeStatus = canWrite && access.can('changeStatus');
  const canDelete = canWrite && access.can('delete');
  const mayReorder = canWrite && access.can('reorder');
  const canReorder = mayReorder && filters.sortBy === 'precedence' && !hasActiveFilters;

  const handleSave = async (values, onProgress) => {
    try {
      if (formState.embroidery) {
        await embroideryApi.updateEmbroidery(formState.embroidery._id, values, onProgress);
        toast.success('Embroidery updated.');
      } else {
        await embroideryApi.createEmbroidery(values, onProgress);
        toast.success('Embroidery added.');
      }
      setFormState({ open: false, embroidery: null });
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
    if (row) await runRowAction(row, embroideryApi.deleteEmbroidery, `"${row.name}" deleted.`);
  };

  const columns = [
    { key: 'precedence', label: '#', width: '56px', render: (row) => <span className="text-gray-500">{row.precedence}</span> },
    {
      key: 'image',
      label: 'Image',
      width: '76px',
      render: (row) => (row.images?.length ? (
        <button
          type="button"
          onClick={() => setPreview(row)}
          className="relative block h-12 w-12 overflow-hidden rounded-md border border-gray-200 bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
          aria-label={`View images of ${row.name}`}
          title="View images"
        >
          <img src={row.images[0].url} alt="" className="h-full w-full object-cover" loading="lazy" />
          {row.images.length > 1 && (
            <span className="absolute bottom-0 right-0 rounded-tl bg-gray-900/70 px-1 text-[10px] text-white">+{row.images.length - 1}</span>
          )}
        </button>
      ) : (
        <span className="flex h-12 w-12 items-center justify-center rounded-md border border-dashed border-gray-200 text-center text-[10px] leading-tight text-gray-400">No image</span>
      )),
    },
    {
      key: 'name',
      label: 'Name',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-gray-900 break-words">{row.name}</p>
          {row.description && <p className="text-xs text-gray-500 break-words">{row.description}</p>}
        </div>
      ),
    },
    {
      key: 'embroideryType',
      label: 'Type',
      width: '110px',
      render: (row) => (row.embroideryType
        ? <Badge variant={EMBROIDERY_TYPE_BADGE[row.embroideryType]}>{embroideryTypeLabel(row.embroideryType)}</Badge>
        : <span className="text-gray-400">Not set</span>),
    },
    { key: 'code', label: 'Code', width: '140px', render: (row) => <span className="font-mono text-sm text-gray-700 break-all">{row.code}</span> },
    {
      key: 'price',
      label: 'Price',
      width: '110px',
      render: (row) => (formatPrice(row.price)
        ? <span className="tabular-nums text-gray-900">{formatPrice(row.price)}</span>
        : <span className="text-gray-400">Not set</span>),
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
          onMove={(direction) => runRowAction(row, (rowId) => embroideryApi.moveEmbroidery(rowId, direction))}
        />
      ),
    });
  }

  const actions = [
    canEdit && { label: 'Edit', variant: 'secondary', onClick: (row) => setFormState({ open: true, embroidery: row }), disabled: (row) => busyId === row._id },
    canChangeStatus && {
      label: 'Deactivate',
      variant: 'ghost',
      show: (row) => row.status === 'A',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, embroideryApi.deactivateEmbroidery, `"${row.name}" marked inactive.`),
    },
    canChangeStatus && {
      label: 'Activate',
      variant: 'ghost',
      show: (row) => row.status === 'I',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, embroideryApi.activateEmbroidery, `"${row.name}" marked active.`),
    },
    canDelete && { label: 'Delete', variant: 'danger', onClick: (row) => setPendingDelete(row), disabled: (row) => busyId === row._id },
  ].filter(Boolean);

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Embroidery Master</h1>
          <p className="text-sm text-gray-500">The embroidery designs you offer.</p>
        </div>
        {canCreate && (
          <Button
            onClick={() => setFormState({ open: true, embroidery: null })}
            disabled={!!limitReached}
            title={limitReached ? 'Embroidery limit reached' : undefined}
          >
            Add embroidery
          </Button>
        )}
      </div>

      <UsageBar usage={usage} singular="embroidery" plural="embroidery records" />

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Embroidery Master is read-only for your account.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="embroidery-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="embroidery-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name or code…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="Type" options={TYPE_OPTIONS} value={filters.embroideryType} onChange={(v) => updateFilter('embroideryType', v || 'all')} />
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
          <p className="text-xs text-gray-500">To move embroidery up or down, sort by “Your order” and clear the filters.</p>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState
            title="Could not load embroidery"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.embroideries}
            keyField="_id"
            actions={actions}
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No embroidery matches your filters' : 'No embroidery yet'}
                description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Add your first embroidery design.' : ''}
              />
            )}
            caption="Embroidery"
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
        <EmbroideryFormModal
          canSetPrecedence={mayReorder}
          key={formState.embroidery?._id || 'new'}
          embroidery={formState.embroidery}
          total={usage?.used ?? 0}
          imageRules={data.imageRules}
          onSubmit={handleSave}
          onClose={() => setFormState({ open: false, embroidery: null })}
        />
      )}

      {preview && (
        <ImageGalleryModal images={preview.images} title={preview.name} onClose={() => setPreview(null)} />
      )}

      <Modal
        isOpen={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Delete embroidery"
        size="sm"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>Delete</Button>
          </div>
        )}
      >
        <p className="text-sm text-gray-700">
          Delete <span className="font-semibold">“{nameWithType(pendingDelete?.name, pendingDelete?.embroideryType)}”</span> ({pendingDelete?.code})? This frees one slot of your embroidery limit, its name and code can be used again, its images are removed, and the records below it move up one place.
        </p>
      </Modal>
    </div>
  );
};

export default EmbroideryMasterPage;
