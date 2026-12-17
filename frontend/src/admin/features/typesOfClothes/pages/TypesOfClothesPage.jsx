import { useCallback, useEffect, useState } from 'react';
import * as api from '../api/typesOfClothesApi';
import ClothFormModal from '../components/ClothFormModal';
import SubTypesPanel from '../components/SubTypesPanel';
import { SORT_OPTIONS, STATUS_OPTIONS } from '../constants';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Modal from '../../../../components/common/Modal/Modal';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import MoveButtons from '../../../../components/common/MoveButtons';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import UsageBar from '../../../../components/common/UsageBar';
import { useToast } from '../../../../components/common/Toast';
import { formatZonedDate } from '../../../../utils/zonedDate';
import { formatPrice } from '../../../../utils/price';

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));
const DEFAULT_FILTERS = { search: '', status: 'all', sortBy: 'precedence', fromDate: null, toDate: null };
const SEARCH_DEBOUNCE_MS = 300;
const TYPE_OPTIONS_LIMIT = 100;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const Chevron = ({ open }) => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className={`h-4 w-4 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true">
    <path d="M7.5 5l5 5-5 5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// Types to move a sub type to (edit form): server-side search, first page.
const loadTypeOptions = (search) => api
  .getTypes({ page: 1, limit: TYPE_OPTIONS_LIMIT, sortBy: 'precedence', status: 'all', search })
  .then((result) => result.types.map((t) => ({ value: t._id, label: t.status === 'A' ? t.name : `${t.name} (inactive)` })));

/**
 * Types of Clothes: the vendor's main types (Kurta, Izar, ...) in their own
 * order, each row expanding to manage its sub types (Kurta1, Kurta2, ...).
 * Write actions follow canWrite (types) / subTypes.canWrite from the backend;
 * sub types are hidden entirely when subTypes.visible is false.
 */
const TypesOfClothesPage = () => {
  const access = useModuleAccess('TYPES_OF_CLOTHES');
  const toast = useToast();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ types: [], pagination: null, usage: null, canWrite: false, subTypes: { visible: false, canWrite: false } });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [expanded, setExpanded] = useState(() => new Set());
  // Bumped per type when the type itself changes, so its open panel refetches.
  const [panelSignals, setPanelSignals] = useState({});
  const [formState, setFormState] = useState({ open: false, type: null });
  const [pendingConfirm, setPendingConfirm] = useState(null); // { kind: 'delete'|'deactivate', type }
  const [busyId, setBusyId] = useState(null);
  // workId -> name, to show each type's works not needed (refreshed when the form loads them).
  const [workNames, setWorkNames] = useState(() => new Map());

  useEffect(() => {
    const controller = new AbortController();
    api.getWorkOptions(controller.signal)
      .then((result) => setWorkNames(new Map((result.works || []).map((work) => [work._id, work.name]))))
      .catch(() => {});
    return () => controller.abort();
  }, []);

  // The type form's works - fresh each time it opens.
  const loadWorks = useCallback(async () => {
    const result = await api.getWorkOptions();
    const list = result.works || [];
    setWorkNames(new Map(list.map((work) => [work._id, work.name])));
    return list;
  }, []);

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
      .getTypes(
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
        if (result.types.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load types of clothes.');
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

  const toggleExpanded = (typeId) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(typeId)) next.delete(typeId);
      else next.add(typeId);
      return next;
    });
  };

  const { usage, canWrite, pagination, subTypes: subTypeAccess } = data;
  // canWrite: the vendor may write at all; access: what this user may do.
  const canCreate = canWrite && access.can('create');
  const canEdit = canWrite && access.can('edit');
  const canChangeStatus = canWrite && access.can('changeStatus');
  const canDelete = canWrite && access.can('delete');
  const mayReorder = canWrite && access.can('reorder');
  const limitReached = usage && usage.limit !== null && usage.remaining === 0;
  const hasActiveFilters = searchInput.trim() !== '' || filters.status !== 'all' || filters.fromDate || filters.toDate;
  // Arrows only when the vendor sees the true order: every row, in precedence order.
  const canReorder = mayReorder && filters.sortBy === 'precedence' && !hasActiveFilters;

  const handleSave = async ({ name, price, precedence, subTypes, skippedWorkIds }) => {
    try {
      const editedType = formState.type;
      if (editedType) {
        await api.updateType(editedType._id, { name, price, precedence, subTypes, skippedWorkIds });
        toast.success(subTypes ? 'Type and sub types updated.' : 'Type updated.');
        // Its open sub type panel shows the new list.
        if (subTypes) setPanelSignals((prev) => ({ ...prev, [editedType._id]: (prev[editedType._id] || 0) + 1 }));
      } else {
        await api.createType({ name, price, precedence, subTypes, skippedWorkIds });
        toast.success(subTypes?.length ? `Type added with ${subTypes.length} sub type(s).` : 'Type added.');
      }
      setFormState({ open: false, type: null });
      reload();
      return { success: true };
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field, e.message]));
      return { success: false, message: err.message, fieldErrors };
    }
  };

  // Every live sub type of a type, in order - for the type's edit form.
  const loadAllSubTypes = async (typeId) => {
    const all = [];
    for (let nextPage = 1; ; nextPage += 1) {
      const result = await api.getSubTypes({ typeId, page: nextPage, limit: 100, status: 'all', sortBy: 'precedence' });
      all.push(...result.subTypes);
      if (!result.pagination || nextPage >= result.pagination.totalPages) return all;
    }
  };

  const runTypeAction = async (type, action, { refreshPanel = false } = {}) => {
    setBusyId(type._id);
    try {
      const result = await action(type._id);
      if (result?.message) toast.success(result.message);
      reload();
      if (refreshPanel) setPanelSignals((prev) => ({ ...prev, [type._id]: (prev[type._id] || 0) + 1 }));
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setBusyId(null);
    }
  };

  // apiRequest resolves to the response `data`, so the toast text is built here.
  const withMessage = (call, message) => async (typeId) => {
    await call(typeId);
    return { message };
  };

  // Deactivating also deactivates its active sub types - say how many.
  const deactivateWithMessage = (type) => async (typeId) => {
    const result = await api.deactivateType(typeId);
    const count = result?.subTypesDeactivated || 0;
    return {
      message: count
        ? `"${type.name}" and ${count} sub type${count === 1 ? '' : 's'} marked inactive.`
        : `"${type.name}" marked inactive.`,
    };
  };

  const confirmPending = async () => {
    const pending = pendingConfirm;
    setPendingConfirm(null);
    if (!pending) return;
    const { kind, type } = pending;
    if (kind === 'delete') {
      await runTypeAction(type, withMessage(api.deleteType, `"${type.name}" deleted.`));
      setExpanded((prev) => {
        const next = new Set(prev);
        next.delete(type._id);
        return next;
      });
    } else {
      await runTypeAction(type, deactivateWithMessage(type), { refreshPanel: true });
    }
  };

  const deactivate = (type) => {
    // Its active sub types go inactive too - confirm when it has any.
    if (subTypeAccess?.visible && type.subTypeCount > 0) setPendingConfirm({ kind: 'deactivate', type });
    else runTypeAction(type, deactivateWithMessage(type), { refreshPanel: true });
  };

  const renderTypeRow = (type) => {
    const isOpen = expanded.has(type._id);
    const busy = busyId === type._id;
    const price = formatPrice(type.price);
    const hasSubTypes = subTypeAccess?.visible && type.subTypeCount > 0;
    const notNeeded = (type.skippedWorkIds || []).map((workId) => workNames.get(workId)).filter(Boolean);
    return (
      <li key={type._id} className="border-b border-gray-100 last:border-b-0">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          {subTypeAccess?.visible ? (
            <button
              type="button"
              onClick={() => toggleExpanded(type._id)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              aria-expanded={isOpen}
              aria-label={`${isOpen ? 'Hide' : 'Show'} sub types of ${type.name}`}
            >
              <Chevron open={isOpen} />
            </button>
          ) : null}
          <span className="w-8 text-sm text-gray-500" title="Precedence">{type.precedence}</span>
          <div className="min-w-0 flex-1">
            <p className="font-medium text-gray-900 break-words">{type.name}</p>
            <p className="text-xs text-gray-500">
              {price
                ? <span className="font-medium text-gray-700">Price {price}</span>
                : <span>{hasSubTypes ? 'Priced by sub type' : 'No price set'}</span>}
              {' · '}
              {subTypeAccess?.visible && `${type.subTypeCount ?? 0} sub type${type.subTypeCount === 1 ? '' : 's'} · `}
              Created {formatZonedDate(type.createdAt)}
            </p>
            {notNeeded.length > 0 && (
              <p className="mt-0.5 text-xs text-amber-700 break-words">Not needed: {notNeeded.join(', ')}</p>
            )}
          </div>
          <Badge variant={type.status === 'A' ? 'green' : 'gray'} dot>
            {type.status === 'A' ? 'Active' : 'Inactive'}
          </Badge>
          {canReorder && (
            <MoveButtons
              itemLabel={type.name}
              isFirst={type.precedence === 1}
              isLast={type.precedence === pagination?.total}
              disabled={busy}
              onMove={(direction) => runTypeAction(type, (typeId) => api.moveType(typeId, direction))}
            />
          )}
          {(canEdit || canChangeStatus || canDelete) && (
            <div className="flex flex-wrap gap-1.5">
              {canEdit && <Button size="sm" variant="secondary" disabled={busy} onClick={() => setFormState({ open: true, type })}>Edit</Button>}
              {!canChangeStatus ? null : type.status === 'A' ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => deactivate(type)}>Deactivate</Button>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => runTypeAction(type, withMessage(api.activateType, `"${type.name}" marked active.`), { refreshPanel: true })}
                >
                  Activate
                </Button>
              )}
              {canDelete && <Button size="sm" variant="danger" disabled={busy} onClick={() => setPendingConfirm({ kind: 'delete', type })}>Delete</Button>}
            </div>
          )}
        </div>
        {isOpen && subTypeAccess?.visible && (
          <div className="border-t border-gray-100 bg-gray-50 px-4 py-3 sm:pl-14">
            <SubTypesPanel
              type={type}
              reloadSignal={panelSignals[type._id] || 0}
              onChanged={reload}
              loadTypeOptions={loadTypeOptions}
            />
          </div>
        )}
      </li>
    );
  };

  const confirmType = pendingConfirm?.type;
  const confirmSubCount = subTypeAccess?.visible ? confirmType?.subTypeCount || 0 : 0;

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Types of Clothes</h1>
          <p className="text-sm text-gray-500">
            The clothes you stitch{subTypeAccess?.visible ? ', and their sub types' : ''}, in your own order.
          </p>
        </div>
        {canCreate && (
          <Button
            onClick={() => setFormState({ open: true, type: null })}
            disabled={!!limitReached}
            title={limitReached ? 'Type limit reached' : undefined}
          >
            Add type
          </Button>
        )}
      </div>

      <UsageBar usage={usage} singular="type" plural="types" />

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Types of Clothes is read-only for your account.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="cloth-type-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="cloth-type-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search types by name…"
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
          <div className="flex items-end">
            <Button variant="outline" onClick={clearFilters} disabled={!hasActiveFilters} fullWidth>
              Clear filters
            </Button>
          </div>
        </div>
        {mayReorder && !canReorder && (
          <p className="text-xs text-gray-500">To move types up or down, sort by “Your order” and clear the filters.</p>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState
            title="Could not load types of clothes"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : loading && data.types.length === 0 ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : data.types.length === 0 ? (
          <EmptyState
            size="sm"
            title={hasActiveFilters ? 'No types match your filters' : 'No types of clothes yet'}
            description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Add your first type, e.g. Kurta.' : ''}
          />
        ) : (
          <ul aria-label="Types of clothes" aria-busy={loading} className={loading ? 'opacity-60' : ''}>
            {data.types.map(renderTypeRow)}
          </ul>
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
        <ClothFormModal
          kind="type"
          item={formState.type}
          canSetPrecedence={mayReorder}
          total={usage?.used ?? 0}
          subTypes={subTypeAccess?.visible ? {
            canWrite: !!subTypeAccess.canWrite,
            limit: subTypeAccess.limit ?? null,
            load: formState.type ? () => loadAllSubTypes(formState.type._id) : undefined,
          } : undefined}
          works={{ load: loadWorks }}
          onSubmit={handleSave}
          onClose={() => setFormState({ open: false, type: null })}
        />
      )}

      <Modal
        isOpen={!!pendingConfirm}
        onClose={() => setPendingConfirm(null)}
        title={pendingConfirm?.kind === 'delete' ? 'Delete type' : 'Deactivate type'}
        size="sm"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingConfirm(null)}>Cancel</Button>
            <Button variant={pendingConfirm?.kind === 'delete' ? 'danger' : 'primary'} onClick={confirmPending}>
              {pendingConfirm?.kind === 'delete' ? 'Delete' : 'Deactivate'}
            </Button>
          </div>
        )}
      >
        {pendingConfirm?.kind === 'delete' ? (
          <p className="text-sm text-gray-700">
            Delete <span className="font-semibold">“{confirmType?.name}”</span>
            {confirmSubCount > 0 && <> and its <span className="font-semibold">{confirmSubCount} sub type{confirmSubCount === 1 ? '' : 's'}</span></>}?
            {' '}The types below it move up one place.
          </p>
        ) : (
          <p className="text-sm text-gray-700">
            Deactivate <span className="font-semibold">“{confirmType?.name}”</span>? Its active sub types will be marked inactive too,
            and stay inactive when you activate it again.
          </p>
        )}
      </Modal>
    </div>
  );
};

export default TypesOfClothesPage;
