import { useCallback, useEffect, useState } from 'react';
import * as roleMasterApi from '../api/roleMasterApi';
import RoleFormModal from '../components/RoleFormModal';
import RoleUsersNotice from '../components/RoleUsersNotice';
import { SORT_OPTIONS, STATUS_OPTIONS, PERMISSION_LABELS } from '../constants';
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
import { useToast } from '../../../../components/common/Toast';
import { formatZonedDate } from '../../../../utils/zonedDate';
import { useModuleAccess, useModuleAccessState } from '../../../modules/hooks/useModuleAccess';

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));
const DEFAULT_FILTERS = { search: '', status: 'all', sortBy: 'newest', fromDate: null, toDate: null };
const SEARCH_DEBOUNCE_MS = 300;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const CLOSED_FORM = { open: false, role: null, readOnly: false };

/**
 * Role Master: roles for staff users - a name and, per module, the operations
 * allowed. List (server-side search / status / sort / created-date range /
 * pagination), usage against the plan limit, add / edit (incl. active /
 * inactive) / delete. Deactivating or deleting tells who loses access but
 * never blocks. Write actions are hidden when the backend reports
 * canWrite: false (vendor's feature switched off - read only) or the user
 * lacks the permission; a staff user can only put in a role the permissions
 * they hold themselves.
 */
const RoleMasterPage = () => {
  const toast = useToast();
  const access = useModuleAccess('ROLE_MASTER');
  const { can: userCan, isOwner } = useModuleAccessState();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState({ roles: [], pagination: null, usage: null, canWrite: false });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [formState, setFormState] = useState(CLOSED_FORM);
  // Loaded once, the first time the form opens.
  const [assignableModules, setAssignableModules] = useState(null);
  const [modulesError, setModulesError] = useState('');

  // { role, info?, loading, error? } while the delete confirmation is open.
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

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

    roleMasterApi
      .getRoles(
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
        if (result.roles.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load roles.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [page, pageSize, filters, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const ensureAssignableModules = () => {
    if (assignableModules) return;
    setModulesError('');
    roleMasterApi
      .getAssignableModules()
      .then((modules) => setAssignableModules(modules || []))
      .catch((err) => setModulesError(err.message || 'Something went wrong.'));
  };

  const openForm = (role, readOnly = false) => {
    ensureAssignableModules();
    setFormState({ open: true, role, readOnly });
  };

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
  const canCreate = canWrite && access.can('create');
  const canEdit = canWrite && access.can('edit');
  const canDelete = canWrite && access.can('delete');
  // A staff user may only give the permissions they hold.
  const canGrant = isOwner ? undefined : userCan;
  const limitReached = usage && usage.limit !== null && usage.remaining === 0;

  const handleSave = async (values) => {
    try {
      if (formState.role) {
        const result = await roleMasterApi.updateRole(formState.role._id, values);
        if (result?.affectedUsers > 0) {
          toast.warning(`Role updated - ${result.affectedUsers} user(s) lost access to its modules.`);
        } else {
          toast.success('Role updated.');
        }
      } else {
        await roleMasterApi.createRole(values);
        toast.success('Role added.');
      }
      setFormState(CLOSED_FORM);
      reload();
      return { success: true };
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field, e.message]));
      return { success: false, message: err.message, fieldErrors };
    }
  };

  const askDelete = (role) => {
    setPendingDelete({ role, loading: true });
    roleMasterApi
      .getRoleUsers(role._id)
      .then((info) => setPendingDelete((prev) => (prev?.role._id === role._id ? { role, info, loading: false } : prev)))
      .catch((err) => setPendingDelete((prev) => (prev?.role._id === role._id ? { role, loading: false, error: err.message || 'unknown error' } : prev)));
  };

  const confirmDelete = async () => {
    const role = pendingDelete?.role;
    if (!role) return;
    setDeleting(true);
    try {
      const result = await roleMasterApi.deleteRole(role._id);
      toast.success(result?.affectedUsers > 0
        ? `"${role.roleName}" deleted - ${result.affectedUsers} user(s) lost access to its modules.`
        : `"${role.roleName}" deleted.`);
      setPendingDelete(null);
      reload();
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setDeleting(false);
    }
  };

  const columns = [
    {
      key: 'roleName',
      label: 'Role',
      render: (row) => (
        <div className="min-w-0">
          <p className="font-medium text-gray-900 break-words">{row.roleName}</p>
          {row.description && <p className="text-xs text-gray-500 break-words">{row.description}</p>}
        </div>
      ),
    },
    {
      key: 'modules',
      label: 'Modules',
      render: (row) => (row.modules.length === 0 ? (
        <span className="text-sm text-gray-400">No modules yet</span>
      ) : (
        <div className="flex flex-wrap gap-1">
          {row.modules.map((m) => (
            <span key={m.moduleCode} title={m.permissions.map((key) => PERMISSION_LABELS[key] || key).join(', ')}>
              <Badge variant={m.isAvailable ? 'blue' : 'gray'} outline={!m.isAvailable} size="sm">
                {m.moduleName}{!m.isAvailable && ' (unavailable)'}
              </Badge>
            </span>
          ))}
        </div>
      )),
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

  const actions = [
    canEdit
      ? { label: 'Edit', variant: 'secondary', onClick: (row) => openForm(row) }
      : { label: 'View', variant: 'secondary', onClick: (row) => openForm(row, true) },
    ...(canDelete ? [{ label: 'Delete', variant: 'danger', onClick: (row) => askDelete(row) }] : []),
  ];

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Role Master</h1>
          <p className="text-sm text-gray-500">Roles decide which modules your users can use, and what they can do in them.</p>
        </div>
        {canCreate && (
          <Button
            onClick={() => openForm(null)}
            disabled={!!limitReached}
            title={limitReached ? 'Role limit reached' : undefined}
          >
            Add role
          </Button>
        )}
      </div>

      <UsageBar usage={usage} singular="role" plural="roles" />

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Role Master is read-only for your account.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="role-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="role-search"
              type="search"
              value={searchInput}
              maxLength={50}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by role name…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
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
            title="Could not load roles"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.roles}
            keyField="_id"
            actions={actions}
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No roles match your filters' : 'No roles yet'}
                description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Add your first role, e.g. "Cutter" with access to Measurement Master.' : ''}
              />
            )}
            caption="Roles"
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
        <RoleFormModal
          key={formState.role?._id || 'new'}
          role={formState.role}
          readOnly={formState.readOnly}
          canGrant={canGrant}
          assignableModules={assignableModules}
          modulesError={modulesError}
          onSubmit={handleSave}
          onClose={() => setFormState(CLOSED_FORM)}
        />
      )}

      <Modal
        isOpen={!!pendingDelete}
        onClose={deleting ? undefined : () => setPendingDelete(null)}
        title="Delete role"
        size="md"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)} disabled={deleting}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete} loading={deleting} loadingText="Deleting…" disabled={pendingDelete?.loading}>
              Delete
            </Button>
          </div>
        )}
      >
        <div className="space-y-3">
          <p className="text-sm text-gray-700">
            Delete <span className="font-semibold">“{pendingDelete?.role.roleName}”</span>? This frees one slot of your role limit.
          </p>
          <RoleUsersNotice info={pendingDelete?.info} loading={pendingDelete?.loading} error={pendingDelete?.error} />
        </div>
      </Modal>
    </div>
  );
};

export default RoleMasterPage;
