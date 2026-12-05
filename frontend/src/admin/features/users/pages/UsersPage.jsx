import { useCallback, useEffect, useMemo, useState } from 'react';
import * as usersApi from '../api/usersApi';
import UserFormModal from '../components/UserFormModal';
import { SORT_OPTIONS, STATUS_OPTIONS } from '../constants';
import { formatDay } from '../accessModel';
import { PERMISSION_LABELS } from '../../../modules/permissions';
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
import BulkActionBar from '../../../../components/common/BulkActionBar';
import { useToast } from '../../../../components/common/Toast';
import { formatZonedDate } from '../../../../utils/zonedDate';

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));
const DEFAULT_FILTERS = { search: '', status: 'all', roleId: '', designationId: '', sortBy: 'newest', fromDate: null, toDate: null };
const SEARCH_DEBOUNCE_MS = 300;
const CLOSED_FORM = { open: false, user: null, readOnly: false };
const EMPTY_DATA = {
  users: [], pagination: null, usage: null,
  canWrite: false, canCreate: false, canEdit: false, canDelete: false, canChangeStatus: false,
};

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

const accessTitle = (access) => access
  .map((entry) => `${entry.moduleName}: ${entry.permissions.map((key) => PERMISSION_LABELS[key] || key).join(', ')}`)
  .join('\n');

/**
 * Users: the vendor's staff accounts (the owner is never listed). List with
 * server-side search / status / role / sort / created-date range /
 * pagination, usage against the plan limit, add / edit (details, roles with
 * expiry dates, per-user permissions) / activate / deactivate / delete, one
 * at a time or in bulk. Actions follow what the backend reports: canWrite
 * (Role Master on for the vendor), the user's own permissions, and per row
 * canManage (never yourself; a staff user only manages users whose access
 * is within their own).
 */
const UsersPage = () => {
  const toast = useToast();
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);

  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Roles / modules / limits for the form and the role filter - loaded once
  // (again after every save, since usage changes).
  const [options, setOptions] = useState(null);
  const [optionsError, setOptionsError] = useState('');
  const [optionsKey, setOptionsKey] = useState(0);

  const [formState, setFormState] = useState(CLOSED_FORM);
  const [selectedIds, setSelectedIds] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState('');
  // { ids, label } while the delete confirmation is open.
  const [pendingDelete, setPendingDelete] = useState(null);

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

    usersApi
      .getUsers(
        {
          page,
          limit: pageSize,
          search: filters.search,
          status: filters.status,
          roleId: filters.roleId,
          designationId: filters.designationId,
          sortBy: filters.sortBy,
          fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
          toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
        },
        controller.signal
      )
      .then((result) => {
        if (result.users.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setSelectedIds([]);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load users.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [page, pageSize, filters, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    setOptionsError('');
    usersApi
      .getUserFormOptions(controller.signal)
      .then(setOptions)
      .catch((err) => {
        if (err?.name !== 'AbortError') setOptionsError(err.message || 'Something went wrong.');
      });
    return () => controller.abort();
  }, [optionsKey]);

  const reload = useCallback(() => {
    setReloadKey((k) => k + 1);
    setOptionsKey((k) => k + 1);
  }, []);

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  };

  const hasActiveFilters = searchInput.trim() !== '' || filters.status !== 'all' || !!filters.roleId || !!filters.designationId
    || filters.fromDate || filters.toDate;
  const { usage, pagination, canWrite, canCreate, canEdit, canDelete, canChangeStatus } = data;
  const userUsage = usage?.users || null;
  const extraUsage = usage?.extraModules || null;
  const limitReached = userUsage && userUsage.limit !== null && userUsage.remaining === 0;
  const canBulk = canChangeStatus || canDelete;

  const roleOptions = useMemo(
    () => [{ value: '', label: 'All roles' }, ...(options?.roles || []).map((role) => ({ value: role.roleId, label: role.roleName }))],
    [options]
  );
  // Designations are shown only while Designation Master is available.
  const designationsEnabled = !!options?.designationsEnabled;
  const designationOptions = useMemo(
    () => [
      { value: '', label: 'All designations' },
      ...(options?.designations || []).map((d) => ({ value: d.designationId, label: d.status === 'A' ? d.name : `${d.name} (inactive)` })),
    ],
    [options]
  );

  const manageableIds = useMemo(() => new Set(data.users.filter((u) => u.canManage).map((u) => u._id)), [data.users]);
  const selectedUsers = data.users.filter((u) => selectedIds.includes(u._id));

  const openForm = (user, readOnly = false) => {
    if (!options) setOptionsKey((k) => k + 1);
    setFormState({ open: true, user, readOnly });
  };

  const handleSave = async (values) => {
    try {
      if (formState.user) {
        await usersApi.updateUser(formState.user._id, values);
        toast.success('User updated.');
      } else {
        await usersApi.createUser(values);
        toast.success('User added.');
      }
      setFormState(CLOSED_FORM);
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
      toast.success(successMessage);
      reload();
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setBusyId(null);
    }
  };

  const runBulk = async (key, action, ids, successMessage) => {
    setBulkBusy(key);
    try {
      const result = await action(ids);
      toast.success(successMessage(result));
      setSelectedIds([]);
      reload();
    } catch (err) {
      toast.error(err.message || 'Something went wrong.');
    } finally {
      setBulkBusy('');
    }
  };

  const confirmDelete = async () => {
    const pending = pendingDelete;
    setPendingDelete(null);
    if (!pending) return;
    if (pending.ids.length === 1) {
      await runRowAction({ _id: pending.ids[0] }, usersApi.deleteUser, `${pending.label} deleted.`);
    } else {
      await runBulk('delete', usersApi.bulkDeleteUsers, pending.ids, (r) => `${r?.deletedCount ?? pending.ids.length} user(s) deleted.`);
    }
  };

  const columns = [
    {
      key: 'name',
      label: 'User',
      render: (row) => (
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium text-gray-900 break-words">
            {row.name}
            {row.isSelf && <Badge size="sm" variant="purple">You</Badge>}
          </p>
          <p className="text-xs text-gray-500 break-all">{row.email}</p>
          <p className="text-xs text-gray-500">{row.phone_no}</p>
        </div>
      ),
    },
    {
      key: 'roles',
      label: 'Roles',
      render: (row) => (row.roles.length === 0 ? (
        <span className="text-sm text-gray-400">No role</span>
      ) : (
        <div className="flex flex-wrap gap-1">
          {row.roles.map((role) => {
            const inactive = role.roleStatus !== 'A';
            const muted = role.isExpired || inactive;
            const note = role.isExpired ? ' (expired)' : inactive ? ' (inactive)' : '';
            return (
              <span key={role.roleId} title={role.expiryDay ? `Until ${formatDay(role.expiryDay)}` : 'No end date'}>
                <Badge size="sm" variant={muted ? 'gray' : 'blue'} outline={muted}>
                  {role.roleName}{note}
                </Badge>
              </span>
            );
          })}
        </div>
      )),
    },
    designationsEnabled && {
      key: 'designations',
      label: 'Designations',
      render: (row) => (row.designations.length === 0 ? (
        <span className="text-sm text-gray-400">None</span>
      ) : (
        <div className="flex flex-wrap gap-1">
          {row.designations.map((designation) => {
            const inactive = designation.status !== 'A';
            return (
              <span key={designation.designationId} title={`${designation.code}${inactive ? ' · inactive' : ''}`}>
                <Badge size="sm" variant={inactive ? 'gray' : 'purple'} outline={inactive}>
                  {designation.name}{inactive ? ' (inactive)' : ''}
                </Badge>
              </span>
            );
          })}
        </div>
      )),
    },
    {
      key: 'access',
      label: 'Access',
      render: (row) => {
        const extras = row.extraModules.filter((m) => !m.isExpired && m.isAvailable).length;
        return (
          <div className="flex flex-wrap items-center gap-1" title={accessTitle(row.access)}>
            {row.hasAccess ? (
              <Badge size="sm" variant="green">{row.access.length} module{row.access.length === 1 ? '' : 's'}</Badge>
            ) : (
              <Badge size="sm" variant="red">No access</Badge>
            )}
            {extras > 0 && <Badge size="sm" variant="yellow">+{extras} extra</Badge>}
          </div>
        );
      },
    },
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
    {
      key: 'lastLoginAt',
      label: 'Last signed in',
      width: '130px',
      render: (row) => (row.lastLoginAt ? formatZonedDate(row.lastLoginAt) : <span className="text-gray-400">Never</span>),
    },
    { key: 'createdAt', label: 'Created', width: '120px', render: (row) => formatZonedDate(row.createdAt) },
  ].filter(Boolean);

  const mayEditRow = (row) => canEdit && row.canManage;
  const actions = selectedIds.length > 0 ? [] : [
    { label: 'Edit', variant: 'secondary', show: mayEditRow, disabled: (row) => busyId === row._id, onClick: (row) => openForm(row) },
    { label: 'View', variant: 'secondary', show: (row) => !mayEditRow(row), onClick: (row) => openForm(row, true) },
    canChangeStatus && {
      label: 'Deactivate',
      variant: 'ghost',
      show: (row) => row.canManage && row.status === 'A',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, usersApi.deactivateUser, `"${row.name}" marked inactive.`),
    },
    canChangeStatus && {
      label: 'Activate',
      variant: 'ghost',
      show: (row) => row.canManage && row.status === 'I',
      disabled: (row) => busyId === row._id,
      onClick: (row) => runRowAction(row, usersApi.activateUser, `"${row.name}" marked active.`),
    },
    canDelete && {
      label: 'Delete',
      variant: 'danger',
      show: (row) => row.canManage,
      disabled: (row) => busyId === row._id,
      onClick: (row) => setPendingDelete({ ids: [row._id], label: `"${row.name}"` }),
    },
  ].filter(Boolean);

  const bulkActions = [
    {
      key: 'activate',
      label: `Mark active (${selectedUsers.filter((u) => u.status === 'I').length})`,
      variant: 'secondary',
      hidden: !canChangeStatus || !selectedUsers.some((u) => u.status === 'I'),
      loading: bulkBusy === 'activate',
      disabled: !!bulkBusy,
      onClick: () => runBulk('activate', usersApi.bulkActivateUsers, selectedUsers.filter((u) => u.status === 'I').map((u) => u._id), (r) => `${r?.updatedCount ?? 0} user(s) marked active.`),
    },
    {
      key: 'deactivate',
      label: `Mark inactive (${selectedUsers.filter((u) => u.status === 'A').length})`,
      variant: 'secondary',
      hidden: !canChangeStatus || !selectedUsers.some((u) => u.status === 'A'),
      loading: bulkBusy === 'deactivate',
      disabled: !!bulkBusy,
      onClick: () => runBulk('deactivate', usersApi.bulkDeactivateUsers, selectedUsers.filter((u) => u.status === 'A').map((u) => u._id), (r) => `${r?.updatedCount ?? 0} user(s) marked inactive.`),
    },
    {
      key: 'delete',
      label: `Delete (${selectedUsers.length})`,
      variant: 'danger',
      hidden: !canDelete,
      loading: bulkBusy === 'delete',
      disabled: !!bulkBusy,
      onClick: () => setPendingDelete({ ids: selectedUsers.map((u) => u._id), label: `${selectedUsers.length} users` }),
    },
  ];

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Users</h1>
          <p className="text-sm text-gray-500">The people who sign in to your admin panel, and what each of them can do.</p>
        </div>
        {canCreate && (
          <Button
            onClick={() => openForm(null)}
            disabled={!!limitReached}
            title={limitReached ? 'User limit reached' : undefined}
          >
            Add user
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <UsageBar usage={userUsage} singular="user" plural="users" />
        {extraUsage && extraUsage.limit !== null && (
          <div className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700">
            <p>
              <span className="font-semibold text-gray-900">{extraUsage.used}</span> of {extraUsage.limit} users have extra modules
              {extraUsage.remaining === 0 && <span className="text-red-600"> · limit reached</span>}
            </p>
            {extraUsage.perUserLimit !== null && (
              <p className="mt-1 text-xs text-gray-500">Each user can have up to {extraUsage.perUserLimit} extra module(s) outside their roles.</p>
            )}
          </div>
        )}
      </div>

      {!canWrite && !loading && !loadError && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
          Users are read-only for your account - Role Master is switched off, so users can be viewed but not added or changed.
        </p>
      )}

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="user-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="user-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name, email or phone…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="Status" options={STATUS_OPTIONS} value={filters.status} onChange={(v) => updateFilter('status', v || 'all')} />
          <Dropdown label="Role" options={roleOptions} value={filters.roleId} onChange={(v) => updateFilter('roleId', v || '')} />
          {designationsEnabled && (
            <Dropdown
              label="Designation"
              options={designationOptions}
              value={filters.designationId}
              searchable={designationOptions.length > 8}
              onChange={(v) => updateFilter('designationId', v || '')}
            />
          )}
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
          {/* With the designation filter the grid has one more cell - the
              button then gets its own row on wide screens, aligned right. */}
          <div className={`flex items-end ${designationsEnabled ? 'sm:col-span-2 lg:col-span-4 lg:justify-end' : ''}`}>
            <div className={designationsEnabled ? 'w-full lg:w-48' : 'w-full'}>
              <Button variant="outline" onClick={clearFilters} disabled={!hasActiveFilters} fullWidth>
                Clear filters
              </Button>
            </div>
          </div>
        </div>
      </div>

      <BulkActionBar selectedCount={selectedIds.length} onClear={() => setSelectedIds([])} actions={bulkActions} />

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState
            title="Could not load users"
            description={loadError}
            action={<Button variant="outline" onClick={reload}>Try again</Button>}
          />
        ) : (
          <Table
            columns={columns}
            data={data.users}
            keyField="_id"
            actions={actions}
            selectable={canBulk && manageableIds.size > 0}
            selectedKeys={selectedIds}
            // Only users the signed-in user may manage can be selected.
            onSelectionChange={(keys) => setSelectedIds(keys.filter((key) => manageableIds.has(key)))}
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasActiveFilters ? 'No users match your filters' : 'No users yet'}
                description={hasActiveFilters ? 'Try changing or clearing the filters.' : canCreate ? 'Add your first user and choose what they can do.' : ''}
              />
            )}
            caption="Users"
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
        <UserFormModal
          key={formState.user?._id || 'new'}
          user={formState.user}
          readOnly={formState.readOnly}
          options={options}
          optionsError={optionsError}
          onSubmit={handleSave}
          onClose={() => setFormState(CLOSED_FORM)}
        />
      )}

      <Modal
        isOpen={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        title={pendingDelete?.ids.length > 1 ? 'Delete users' : 'Delete user'}
        size="md"
        footer={(
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>Delete</Button>
          </div>
        )}
      >
        <p className="text-sm text-gray-700">
          Delete <span className="font-semibold">{pendingDelete?.label}</span>? They are signed out at once and can no longer sign in.
          Their email and phone number can then be used for a new user.
        </p>
      </Modal>
    </div>
  );
};

export default UsersPage;
