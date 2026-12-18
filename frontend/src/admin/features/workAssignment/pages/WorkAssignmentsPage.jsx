import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Table from '../../../../components/common/tables/table';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import Checkbox from '../../../../components/common/Checkbox/Checkbox';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import Accordion from '../../../../components/common/Accordion/Accordion';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { WORK_LOCATION_OPTIONS, WORK_LOCATION_BADGE, workLocationLabel } from '../../workMaster/constants/workLocation';
import * as api from '../api/workAssignmentApi';
import useAssignmentActions from '../hooks/useAssignmentActions';
import {
  STATUS_FILTER_OPTIONS, SORT_OPTIONS, PRIORITIES, STATUS_BADGE, PRIORITY_BADGE, statusLabel, priorityLabel, setLabel, formatDay, isOutHouse, isOpen,
} from '../constants/workAssignment';
import OrderCustomerLabel from '../../../../components/common/OrderCustomerLabel';

const PAGE_SIZE_OPTIONS = [20, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));
const LOCATION_FILTER = [{ value: 'all', label: 'In House & Out House' }, ...WORK_LOCATION_OPTIONS];
const PRIORITY_FILTER = [{ value: 'all', label: 'Any priority' }, ...PRIORITIES];
const DEFAULT_FILTERS = {
  search: '', workStatus: 'open', workId: '', workerId: '', workLocation: 'all', priority: 'all', overdue: false, sortBy: 'newest',
};
const SEARCH_DEBOUNCE_MS = 300;

// The page's work per order, in the order the rows came (the sort picked).
const groupByOrder = (assignments) => {
  const groups = new Map();
  assignments.forEach((a) => {
    if (!groups.has(a.orderId)) {
      groups.set(a.orderId, {
        orderId: a.orderId, orderNumber: a.orderNumber, customerName: a.customerName, customerPhone: a.customerPhone, rows: [],
      });
    }
    groups.get(a.orderId).rows.push(a);
  });
  return [...groups.values()];
};

// "3 works · 14 pcs open · 1 late" for a group's header.
const GroupSummary = ({ rows }) => {
  const openPieces = rows.reduce((sum, a) => sum + (isOpen(a) ? a.pieces - a.completedPieces : 0), 0);
  const late = rows.filter((a) => a.isOverdue).length;
  return (
    <span className="flex flex-wrap items-center gap-1.5 text-xs font-normal text-gray-600">
      <Badge size="sm" variant="gray">{rows.length} work{rows.length === 1 ? '' : 's'}</Badge>
      {openPieces > 0 && <Badge size="sm" variant="blue">{openPieces} pcs open</Badge>}
      {late > 0 && <Badge size="sm" variant="red">{late} late</Badge>}
    </span>
  );
};

// Filters can come in the URL (?workerId=..&workLocation=OUT_HOUSE&overdue=1), e.g. from the dashboard.
const filtersFromUrl = (params) => ({
  ...DEFAULT_FILTERS,
  ...Object.fromEntries(['workStatus', 'workId', 'workerId', 'workLocation', 'priority', 'sortBy']
    .filter((key) => params.get(key))
    .map((key) => [key, params.get(key)])),
  overdue: params.get('overdue') === '1',
});

/**
 * Work Assignment (/admin/work-assignments): every piece of work given, in
 * one list - search by order / customer / worker / cloth, filter by status,
 * work, worker, In / Out House, priority and overdue, and act on each
 * (view, hand over, receive, edit, reassign, cancel). Opening an order's
 * work goes to /admin/orders/<id>/work.
 *
 * @param {string} props.ordersPath - the Orders page URL
 */
const WorkAssignmentsPage = ({ ordersPath }) => {
  const access = useModuleAccess('WORK_ASSIGNMENT');
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState(() => filtersFromUrl(searchParams));
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState({ assignments: [], pagination: null, limits: {}, today: null });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [options, setOptions] = useState({ works: [], workers: [] });
  const [openOrders, setOpenOrders] = useState([]);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    api.getFilterOptions(controller.signal)
      .then((result) => setOptions({ works: result.works || [], workers: result.workers || [] }))
      .catch(() => {});
    return () => controller.abort();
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
    api.getAssignments({ ...filters, overdue: filters.overdue ? 'true' : '', page, limit: pageSize }, controller.signal)
      .then((result) => {
        if (result.assignments.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load the work.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [filters, page, pageSize, reloadKey]);

  const groups = useMemo(() => groupByOrder(data.assignments), [data.assignments]);

  const work = useAssignmentActions({ can: access.can, today: data.today, limits: data.limits, onChanged: reload, onMessage: toast.success });

  const updateFilter = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };
  const clearFilters = () => {
    setSearchInput('');
    setFilters(DEFAULT_FILTERS);
    setPage(1);
  };
  const hasActiveFilters = searchInput.trim() !== '' || Object.keys(DEFAULT_FILTERS)
    .some((key) => key !== 'search' && key !== 'sortBy' && filters[key] !== DEFAULT_FILTERS[key]);

  const openOrderWork = (row) => navigate(`${ordersPath}/${encodeURIComponent(row.orderId)}/work`);
  const actions = [{ label: 'Work', variant: 'ghost', onClick: openOrderWork }, ...work.actions];
  const { pagination } = data;

  // The order is the group's header, so rows start at the measurement.
  const columns = [
    { key: 'set', label: 'Measurement', render: (a) => <span className="text-gray-900">{setLabel(a, true)}</span> },
    {
      key: 'work',
      label: 'Work → Worker',
      render: (a) => (
        <div>
          <p className="text-gray-900">{a.workName} → <span className="font-medium">{a.workerName}</span></p>
          <Badge size="sm" variant={WORK_LOCATION_BADGE[a.workLocation]}>{workLocationLabel(a.workLocation)}</Badge>
        </div>
      ),
    },
    { key: 'pieces', label: 'Pieces', align: 'right', width: '80px', render: (a) => <span className="tabular-nums">{a.completedPieces}/{a.pieces}</span> },
    {
      key: 'dates',
      label: 'Given / due',
      width: '130px',
      render: (a) => (
        <div className="text-xs">
          <p>{formatDay(a.givenDate)}</p>
          <p className={a.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}>Due {formatDay(a.endDate)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      width: '150px',
      render: (a) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant={STATUS_BADGE[a.workStatus]} dot>{statusLabel(a)}</Badge>
          {a.priority !== 'NORMAL' && <Badge variant={PRIORITY_BADGE[a.priority]}>{priorityLabel(a.priority)}</Badge>}
          {a.isOverdue && <Badge variant="red">Overdue</Badge>}
        </div>
      ),
    },
  ];

  const mobileCard = (a) => (
    <div className="space-y-1">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-gray-900">{setLabel(a, true)}</p>
        <Badge variant={STATUS_BADGE[a.workStatus]} dot>{statusLabel(a)}</Badge>
      </div>
      <p className="text-sm text-gray-700">{a.workName} → {a.workerName} · {a.completedPieces}/{a.pieces} {isOutHouse(a) ? 'returned' : 'done'}</p>
      <p className={`text-xs ${a.isOverdue ? 'font-semibold text-red-600' : 'text-gray-500'}`}>
        {workLocationLabel(a.workLocation)} · Given {formatDay(a.givenDate)} · Due {formatDay(a.endDate)} · {priorityLabel(a.priority)}
      </p>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold text-gray-900">Work Assignment</h1>
        <p className="text-sm text-gray-500">Every piece of work given to your workers - what is with whom, what is due and what has come back. Give new work from an order.</p>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="assignment-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="assignment-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Customer, phone, order no., worker or cloth…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="Status" options={STATUS_FILTER_OPTIONS} value={filters.workStatus} onChange={(v) => updateFilter('workStatus', v || 'open')} />
          <Dropdown label="Sort by" options={SORT_OPTIONS} value={filters.sortBy} onChange={(v) => updateFilter('sortBy', v || 'newest')} />
          <Dropdown
            label="Work"
            searchable
            clearable
            placeholder="Any work"
            options={options.works.map((w) => ({ value: w._id, label: w.name }))}
            value={filters.workId}
            onChange={(v) => updateFilter('workId', v || '')}
          />
          <Dropdown
            label="Worker"
            searchable
            clearable
            placeholder="Any worker"
            options={options.workers.map((w) => ({ value: w._id, label: w.status === 'A' ? w.name : `${w.name} (inactive)` }))}
            value={filters.workerId}
            onChange={(v) => updateFilter('workerId', v || '')}
          />
          <Dropdown label="In / Out House" options={LOCATION_FILTER} value={filters.workLocation} onChange={(v) => updateFilter('workLocation', v || 'all')} />
          <Dropdown label="Priority" options={PRIORITY_FILTER} value={filters.priority} onChange={(v) => updateFilter('priority', v || 'all')} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Checkbox id="assignment-overdue" label="Only overdue" checked={filters.overdue} onChange={(e) => updateFilter('overdue', e.target.checked)} />
          <Button variant="outline" size="sm" onClick={clearFilters} disabled={!hasActiveFilters}>Clear filters</Button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState title="Could not load the work" description={loadError} action={<Button variant="outline" onClick={reload}>Try again</Button>} />
        ) : loading ? (
          <div className="flex justify-center py-10"><Spinner /></div>
        ) : groups.length === 0 ? (
          <EmptyState
            size="sm"
            title={hasActiveFilters ? 'No work matches your filters' : 'No work given yet'}
            description={hasActiveFilters ? 'Try changing or clearing the filters.' : 'Open an order and use “Work” to give its pieces to your workers.'}
          />
        ) : (
          <div className="space-y-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <p className="text-xs text-gray-500">Work grouped by order. Tap an order to see its work.</p>
              <div className="flex gap-3">
                <button type="button" className="text-xs font-medium text-blue-600 hover:underline" onClick={() => setOpenOrders(groups.map((g) => g.orderId))}>
                  Open all
                </button>
                <button type="button" className="text-xs font-medium text-blue-600 hover:underline" onClick={() => setOpenOrders([])}>
                  Close all
                </button>
              </div>
            </div>
            <Accordion
              id="assignment-orders"
              variant="separated"
              allowMultiple
              openKeys={openOrders}
              onChange={setOpenOrders}
              itemClassName="bg-white transition-colors"
              openItemClassName="border-blue-300! bg-blue-50/60 shadow-sm ring-1 ring-blue-200"
              panelClassName="mx-2 mb-2 overflow-hidden rounded-lg border border-gray-200 bg-white"
              items={groups.map((group) => ({
                key: group.orderId,
                title: (
                  <span className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <OrderCustomerLabel layout="stacked" name={group.customerName} phone={group.customerPhone} orderNumber={group.orderNumber} />
                    <GroupSummary rows={group.rows} />
                  </span>
                ),
                content: (
                  <Table
                    columns={columns}
                    data={group.rows}
                    keyField="_id"
                    actions={actions}
                    renderMobileCard={mobileCard}
                    caption={`Work given on order ${group.orderNumber}`}
                  />
                ),
              }))}
            />
          </div>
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
                  setPageSize(Number(v) || 20);
                  setPage(1);
                }}
              />
              <Pagination currentPage={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} size="sm" />
            </div>
          </div>
        )}
      </div>
      {work.dialogs}
    </div>
  );
};

export default WorkAssignmentsPage;
