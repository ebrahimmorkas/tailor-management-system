import { useCallback, useEffect, useState } from 'react';
import * as api from '../api/typesOfClothesApi';
import ClothFormModal from './ClothFormModal';
import Table from '../../../../components/common/tables/table';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Modal from '../../../../components/common/Modal/Modal';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import MoveButtons from '../../../../components/common/MoveButtons';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import UsageBar from '../../../../components/common/UsageBar';
import { useToast } from '../../../../components/common/Toast';
import { SORT_OPTIONS, STATUS_OPTIONS } from '../constants';
import { formatPrice } from '../../../../utils/price';

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_FILTERS = { search: '', status: 'all', sortBy: 'precedence' };

/**
 * The sub types of one type, shown when its row is expanded: own search /
 * status / sort / pagination, add / edit (incl. moving to another type) /
 * up-down / activate / deactivate / delete.
 *
 * @param {{ _id: string, name: string, status: 'A'|'I' }} props.type
 * @param {number} props.reloadSignal - changes when the type itself changed (status, ...) - refetch
 * @param {Function} props.onChanged - a sub type was added / moved away / deleted (parent refreshes its counts)
 * @param {(search: string) => Promise<Array<{ value, label }>>} props.loadTypeOptions
 */
const SubTypesPanel = ({ type, reloadSignal, onChanged, loadTypeOptions }) => {
  const access = useModuleAccess('TYPES_OF_CLOTHES');
  const toast = useToast();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ subTypes: [], pagination: null, usage: null, canWrite: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formState, setFormState] = useState({ open: false, subType: null });
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busyId, setBusyId] = useState(null);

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
    api
      .getSubTypes({ typeId: type._id, page, limit: PAGE_SIZE, ...filters }, controller.signal)
      .then((result) => {
        if (result.subTypes.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load sub types.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [type._id, page, filters, reloadKey, reloadSignal]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const { usage, canWrite, pagination } = data;
  // canWrite: the vendor may write sub types at all; access: what this user
  // may do (one set of permissions covers types and sub types).
  const canCreate = canWrite && access.can('create');
  const canEdit = canWrite && access.can('edit');
  const canChangeStatus = canWrite && access.can('changeStatus');
  const canDelete = canWrite && access.can('delete');
  const mayReorder = canWrite && access.can('reorder');
  const limitReached = usage && usage.limit !== null && usage.remaining === 0;
  const typeInactive = type.status !== 'A';
  const hasActiveFilters = searchInput.trim() !== '' || filters.status !== 'all';
  // Arrows only when the vendor sees the true order: every row, in precedence order.
  const canReorder = mayReorder && filters.sortBy === 'precedence' && !filters.search && filters.status === 'all';

  const handleSave = async ({ name, price, precedence, typeId }) => {
    try {
      if (formState.subType) {
        await api.updateSubType(formState.subType._id, { name, price, precedence, typeId });
        toast.success(typeId ? `"${name}" moved to another type.` : 'Sub type updated.');
        if (typeId) onChanged();
      } else {
        await api.createSubType({ typeId: type._id, name, price, precedence });
        toast.success('Sub type added.');
        onChanged();
      }
      setFormState({ open: false, subType: null });
      reload();
      return { success: true };
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field, e.message]));
      return { success: false, message: err.message, fieldErrors };
    }
  };

  const runRowAction = async (row, action, successMessage, { countsChange = false } = {}) => {
    setBusyId(row._id);
    try {
      await action(row._id);
      if (successMessage) toast.success(successMessage);
      reload();
      if (countsChange) onChanged();
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    const row = pendingDelete;
    setPendingDelete(null);
    if (row) await runRowAction(row, api.deleteSubType, `"${row.name}" deleted.`, { countsChange: true });
  };

  const columns = [
    { key: 'precedence', label: '#', width: '56px', render: (row) => <span className="text-gray-500">{row.precedence}</span> },
    { key: 'name', label: 'Sub type', render: (row) => <span className="font-medium text-gray-900 break-words">{row.name}</span> },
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
      width: '110px',
      render: (row) => (
        <Badge variant={row.status === 'A' ? 'green' : 'gray'} dot size="sm">
          {row.status === 'A' ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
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
          onMove={(direction) => runRowAction(row, (rowId) => api.moveSubType(rowId, direction))}
        />
      ),
    });
  }

  const actions = [
    canEdit && { label: 'Edit', variant: 'secondary', onClick: (row) => setFormState({ open: true, subType: row }), disabled: (row) => busyId === row._id },
    canChangeStatus && {
      label: 'Deactivate',
      variant: 'ghost',
      show: (row) => row.status === 'A',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, api.deactivateSubType, `"${row.name}" marked inactive.`),
    },
    canChangeStatus && {
      label: 'Activate',
      variant: 'ghost',
      show: (row) => row.status === 'I',
      disabled: (row) => busyId === row._id || typeInactive,
      onClick: (row) => runRowAction(row, api.activateSubType, `"${row.name}" marked active.`),
    },
    canDelete && { label: 'Delete', variant: 'danger', onClick: (row) => setPendingDelete(row), disabled: (row) => busyId === row._id },
  ].filter(Boolean);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <UsageBar usage={usage} singular="sub type" plural="sub types" compact />
        {canCreate && (
          <Button
            size="sm"
            onClick={() => setFormState({ open: true, subType: null })}
            disabled={!!limitReached || typeInactive}
            title={typeInactive ? `Activate ${type.name} to add sub types` : limitReached ? 'Sub type limit reached for this type' : undefined}
          >
            Add sub type
          </Button>
        )}
      </div>

      {typeInactive && (
        <p className="rounded-lg bg-yellow-50 px-3 py-2 text-xs text-yellow-800">
          {type.name} is inactive, so its sub types can't be added or activated.
        </p>
      )}
      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-3 py-2 text-xs text-yellow-800">Sub types are read-only for your account.</p>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          type="search"
          aria-label={`Search sub types of ${type.name}`}
          value={searchInput}
          maxLength={100}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search sub types…"
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <Dropdown size="sm" options={STATUS_OPTIONS} value={filters.status} onChange={(v) => { setFilters((p) => ({ ...p, status: v || 'all' })); setPage(1); }} />
        <Dropdown size="sm" options={SORT_OPTIONS} value={filters.sortBy} onChange={(v) => { setFilters((p) => ({ ...p, sortBy: v || 'precedence' })); setPage(1); }} />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState
            size="sm"
            title="Could not load sub types"
            description={loadError}
            action={<Button variant="outline" size="sm" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.subTypes}
            keyField="_id"
            actions={actions}
            loading={loading}
            compact
            loadingComponent={<div className="flex justify-center py-6"><Spinner size="sm" /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No sub types match your filters' : `No sub types in ${type.name} yet`}
                description={!hasActiveFilters && canCreate && !typeInactive ? `Add one, e.g. ${type.name}1.` : ''}
              />
            )}
            caption={`Sub types of ${type.name}`}
          />
        )}
        {pagination && pagination.totalPages > 1 && !loadError && (
          <div className="flex justify-end border-t border-gray-100 px-3 py-2">
            <Pagination currentPage={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} size="sm" />
          </div>
        )}
      </div>

      {formState.open && (
        <ClothFormModal
          kind="subType"
          item={formState.subType}
          canSetPrecedence={mayReorder}
          total={usage?.used ?? 0}
          parentType={type}
          loadTypeOptions={formState.subType ? loadTypeOptions : undefined}
          onSubmit={handleSave}
          onClose={() => setFormState({ open: false, subType: null })}
        />
      )}

      <Modal
        isOpen={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title="Delete sub type"
        size="sm"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>Delete</Button>
          </div>
        )}
      >
        <p className="text-sm text-gray-700">
          Delete <span className="font-semibold">“{pendingDelete?.name}”</span> from {type.name}? The sub types below it move up one place.
        </p>
      </Modal>
    </div>
  );
};

export default SubTypesPanel;
