import { useCallback, useEffect, useMemo, useState } from 'react';
import Accordion from '../../../../components/common/Accordion/Accordion';
import Badge from '../../../../components/common/Badge/Badge';
import Button from '../../../../components/common/Buttons/Button';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Spinner from '../../../../components/common/Spinner/Spinner';
import AccessState from '../../../../components/common/AccessState';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { formatZonedDateTime } from '../../../../utils/zonedDate';
import * as api from '../api/auditTrailApi';
import { ACTION_META, ACTION_OPTIONS, fieldLabel, valueText } from '../utils/auditFormat';

const PAGE_SIZE_OPTIONS = [20, 50, 100].map((n) => ({ value: String(n), label: `${n} / page` }));
const SEARCH_DEBOUNCE_MS = 350;
const SEARCH_MAX_LENGTH = 100;
const DEFAULT_FILTERS = { userId: '', entity: '', action: '', search: '', fromDate: null, toDate: null };

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

// One entry's header: when, who, what was done to which record.
const EntryTitle = ({ log, entityLabels }) => {
  const meta = ACTION_META[log.action] || { label: log.action, variant: 'gray' };
  const type = entityLabels.get(log.entity) || log.entity;
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
      <span className="shrink-0 text-xs tabular-nums text-gray-500 sm:w-40">{formatZonedDateTime(log.createdAt)}</span>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium text-gray-900">{log.userName || 'Unknown user'}</span>
        <Badge size="sm" variant={meta.variant}>{meta.label}</Badge>
        {log.action !== 'LOGIN' && log.action !== 'LOGOUT' && (
          <span className="min-w-0 truncate text-sm text-gray-700">
            {type}{log.entityLabel ? <span className="font-medium"> · {log.entityLabel}</span> : ''}
          </span>
        )}
        {log.changes.length > 0 && (
          <span className="text-xs text-gray-500">
            {log.changes.length + log.moreChanges} field{log.changes.length + log.moreChanges === 1 ? '' : 's'}
          </span>
        )}
      </div>
    </div>
  );
};

// One entry's details: each field's old and new value, and where it came from.
const EntryDetails = ({ log }) => (
  <div className="space-y-3">
    {log.changes.length > 0 ? (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
              <th className="py-2 pr-3 font-medium">Field</th>
              <th className="py-2 pr-3 font-medium">Before</th>
              <th className="py-2 font-medium">After</th>
            </tr>
          </thead>
          <tbody>
            {log.changes.map((change) => (
              <tr key={change.field} className="border-b border-gray-100 align-top last:border-0">
                <td className="py-2 pr-3 font-medium text-gray-700">{fieldLabel(change.field)}</td>
                <td className="break-all py-2 pr-3 text-red-700">{valueText(change.field, change.from)}</td>
                <td className="break-all py-2 text-green-700">{valueText(change.field, change.to)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {log.moreChanges > 0 && <p className="mt-2 text-xs text-gray-500">…and {log.moreChanges} more field(s) not kept.</p>}
      </div>
    ) : (
      <p className="text-sm text-gray-600">{log.action === 'LOGIN' || log.action === 'LOGOUT' ? 'No changes - a sign in / sign out.' : 'No field changes recorded.'}</p>
    )}
    <p className="text-xs text-gray-500">
      {log.userRole ? `${log.userRole === 'owner' ? 'Owner' : 'Staff'}` : ''}
      {log.ip ? ` · IP ${log.ip}` : ''}
      {log.method && log.path ? ` · ${log.method} ${log.path}` : ''}
    </p>
  </div>
);

/**
 * Audit Trail (/admin/audit-trail) - owner only: who did what and when,
 * with each changed field's old and new value; logins and logouts too.
 * Entries are deleted automatically after the kept period.
 */
const AuditTrailPage = () => {
  const access = useModuleAccess('AUDIT_TRAIL');
  const canView = access.can('view');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: 'loading', logs: [], pagination: null, retentionDays: null, error: '' });
  const [options, setOptions] = useState({ users: [], entities: [] });
  const [openKeys, setOpenKeys] = useState([]);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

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
    api.getFilterOptions(controller.signal).then(setOptions).catch(() => {});
    return () => controller.abort();
  }, [canView, reloadKey]);

  useEffect(() => {
    if (!canView) return undefined;
    const controller = new AbortController();
    api.getLogs({
      page,
      limit: pageSize,
      userId: filters.userId,
      entity: filters.entity,
      action: filters.action,
      search: filters.search,
      fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
      toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
    }, controller.signal)
      .then((result) => {
        setState({ status: 'ready', logs: result.logs, pagination: result.pagination, retentionDays: result.retentionDays, error: '' });
        setOpenKeys([]);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setState((prev) => ({ ...prev, status: 'error', error: err.message || 'Could not load the audit trail.' }));
      });
    return () => controller.abort();
  }, [canView, page, pageSize, filters, reloadKey]);

  const entityLabels = useMemo(() => new Map(options.entities.map((e) => [e.value, e.label])), [options.entities]);
  const userOptions = useMemo(() => options.users.map((u) => ({ value: u._id, label: u.name })), [options.users]);
  const hasActiveFilters = Object.entries(filters).some(([key, value]) => value && value !== DEFAULT_FILTERS[key]);

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };
  const clearFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setSearchInput('');
    setPage(1);
  };

  if (!canView) {
    return <AccessState variant="denied" description="Only the owner can see the audit trail." className="max-w-3xl mx-auto p-6" />;
  }

  const items = state.logs.map((log) => ({
    key: log._id,
    title: <EntryTitle log={log} entityLabels={entityLabels} />,
    content: <EntryDetails log={log} />,
  }));
  const { pagination } = state;

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Audit Trail</h1>
          <p className="text-sm text-gray-500">
            Who changed what, and when - with the old and new values. Logins and logouts too.
            {state.retentionDays ? ` Entries are kept for ${state.retentionDays} days, then deleted automatically.` : ''}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={reload}>Refresh</Button>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="audit-search" className="mb-1 block text-sm font-medium text-gray-700">Record</label>
            <input
              id="audit-search"
              type="search"
              value={searchInput}
              maxLength={SEARCH_MAX_LENGTH}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Order number, customer or name starts with…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="User" searchable clearable options={userOptions} value={filters.userId} onChange={(v) => updateFilter('userId', v || '')} placeholder="Everyone" />
          <Dropdown label="Action" clearable options={ACTION_OPTIONS} value={filters.action} onChange={(v) => updateFilter('action', v || '')} placeholder="Every action" />
          <Dropdown label="Record type" searchable clearable options={options.entities} value={filters.entity} onChange={(v) => updateFilter('entity', v || '')} placeholder="Every type" />
          <DatePicker label="From" value={filters.fromDate || undefined} maxDate={filters.toDate || undefined} onChange={(date) => updateFilter('fromDate', date || null)} />
          <DatePicker label="To" value={filters.toDate || undefined} minDate={filters.fromDate || undefined} onChange={(date) => updateFilter('toDate', date || null)} />
          <div className="flex items-end">
            <Button variant="outline" onClick={clearFilters} disabled={!hasActiveFilters && !searchInput} fullWidth>Clear filters</Button>
          </div>
        </div>
      </div>

      {state.status === 'loading' && <div className="flex justify-center py-16"><Spinner size="lg" /></div>}
      {state.status === 'error' && (
        <EmptyState title="Could not load the audit trail" description={state.error} action={<Button variant="outline" onClick={reload}>Try again</Button>} />
      )}
      {state.status === 'ready' && items.length === 0 && (
        <EmptyState
          title={hasActiveFilters ? 'Nothing matches these filters' : 'Nothing recorded yet'}
          description={hasActiveFilters ? 'Try changing or clearing the filters.' : 'Changes made by you and your staff will show up here.'}
        />
      )}
      {state.status === 'ready' && items.length > 0 && (
        <>
          <Accordion
            id="audit-trail"
            items={items}
            openKeys={openKeys}
            onChange={setOpenKeys}
            allowMultiple
            variant="separated"
            openItemClassName="border-blue-300! bg-blue-50/40 shadow-sm"
            panelClassName="border-t border-gray-200/70 p-3 sm:p-4"
          />
          {pagination && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-gray-500">
                {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <Dropdown size="sm" options={PAGE_SIZE_OPTIONS} value={String(pageSize)} onChange={(v) => { setPageSize(Number(v) || 20); setPage(1); }} />
                <Pagination currentPage={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} size="sm" />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AuditTrailPage;
