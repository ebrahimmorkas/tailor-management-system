import { useCallback, useEffect, useState } from 'react';
import * as stockApi from '../api/fabricStockApi';
import StockBySize from '../components/StockBySize';
import IncreaseStockModal from '../components/IncreaseStockModal';
import RollChangeModal from '../components/RollChangeModal';
import StockHistoryView from '../components/StockHistoryView';
import { meters } from '../stockFormat';
import Table from '../../../../components/common/tables/table';
import Tabs from '../../../../components/common/Tabs/Tabs';
import Modal from '../../../../components/common/Modal/Modal';
import Pagination from '../../../../components/common/Pagination/Pagination';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import Switch from '../../../../components/common/Switch/Switch';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import StatCard from '../../../../components/common/StatCard';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { formatNumber } from '../../../../utils/number';

const SORT_OPTIONS = [
  { value: 'precedence', label: 'Fabric Master order' },
  { value: 'nameAsc', label: 'Name (A–Z)' },
  { value: 'nameDesc', label: 'Name (Z–A)' },
  { value: 'stockAsc', label: 'Stock (low–high)' },
  { value: 'stockDesc', label: 'Stock (high–low)' },
  { value: 'recentlyUpdated', label: 'Recently changed' },
];
const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'A', label: 'Active' },
  { value: 'I', label: 'Inactive' },
];
const PAGE_SIZE_OPTIONS = [10, 25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }));
const DEFAULT_FILTERS = { search: '', status: 'all', sortBy: 'precedence', lowStock: false };
const SEARCH_DEBOUNCE_MS = 300;

const Icon = ({ d }) => (
  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);
const ICONS = {
  fabrics: 'M6.429 9.75L2.25 12l4.179 2.25m0-4.5l5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0l4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0l-5.571 3-5.571-3',
  meters: 'M3.75 3v11.25A2.25 2.25 0 006 16.5h2.25M3.75 3h-1.5m1.5 0h16.5m0 0h1.5m-1.5 0v11.25A2.25 2.25 0 0118 16.5h-2.25m-7.5 0h7.5m-7.5 0l-1 3m8.5-3l1 3m0 0l.5 1.5m-.5-1.5h-9.5m0 0l-.5 1.5',
  low: 'M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z',
};

const FabricCell = ({ row }) => (
  <div className="flex min-w-0 items-center gap-3">
    {row.image ? (
      <img src={row.image.url} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-lg border border-gray-200 object-cover" />
    ) : (
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-dashed border-gray-200 text-[10px] text-gray-400">No image</span>
    )}
    <div className="min-w-0">
      <p className="truncate font-medium text-gray-900">{row.name}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-xs text-gray-500">{row.code}</span>
        {row.status === 'I' && <Badge size="sm" variant="gray">Inactive</Badge>}
      </div>
    </div>
  </div>
);

/**
 * Fabric Stock: every fabric's stock roll by roll. Summary cards (fabrics,
 * meters, low stock), a filterable list, Increase / Decrease / Adjust (each
 * a modal with a live before -> after) and the history - per fabric in a
 * side panel, and for every fabric in the History tab. Only reachable while
 * Fabric Master is fully on for the vendor (the server refuses otherwise).
 */
const FabricStockPage = () => {
  const access = useModuleAccess('FABRIC_STOCK');
  const settingsAccess = useModuleAccess('COMPANY_SETTINGS');
  const toast = useToast();
  const [tab, setTab] = useState('stock');
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [reloadKey, setReloadKey] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  // { kind: 'increase'|'decrease'|'adjust'|'history', fabric }
  const [dialog, setDialog] = useState(null);
  const [fabricOptions, setFabricOptions] = useState([]);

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
    stockApi.getStock({ page, limit: pageSize, ...filters }, controller.signal)
      .then((result) => {
        if (result.fabrics.length === 0 && page > 1) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setData(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err.message || 'Could not load the stock.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [page, pageSize, filters, reloadKey]);

  // Fabric names for the History tab's filter.
  useEffect(() => {
    if (tab !== 'history') return undefined;
    const controller = new AbortController();
    stockApi.getStock({ page: 1, limit: 100, sortBy: 'nameAsc' }, controller.signal)
      .then((result) => setFabricOptions(result.fabrics.map((f) => ({ value: f._id, label: `${f.name} (${f.code})` }))))
      .catch(() => {});
    return () => controller.abort();
  }, [tab, reloadKey]);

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

  const handleDone = (message) => {
    setDialog(null);
    toast.success(message);
    reload();
  };

  const hasFilters = searchInput.trim() !== '' || filters.status !== 'all' || filters.lowStock;
  const overview = data?.overview;
  const threshold = data?.lowStockThreshold ?? null;
  const pagination = data?.pagination;

  const columns = [
    { key: 'fabric', label: 'Fabric', render: (row) => <FabricCell row={row} /> },
    { key: 'stock', label: 'Stock by roll size', render: (row) => <StockBySize fabric={row} /> },
  ];
  const actions = [
    access.can('increaseStock') && { label: 'Increase stock', variant: 'primary', onClick: (row) => setDialog({ kind: 'increase', fabric: row }) },
    access.can('decreaseStock') && { label: 'Decrease stock', variant: 'danger', onClick: (row) => setDialog({ kind: 'decrease', fabric: row }), disabled: (row) => !row.totalRolls },
    access.can('adjustStock') && { label: 'Adjust stock', variant: 'secondary', onClick: (row) => setDialog({ kind: 'adjust', fabric: row }) },
    { label: 'Stock history', variant: 'ghost', onClick: (row) => setDialog({ kind: 'history', fabric: row }) },
  ].filter(Boolean);

  const stockTab = (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Fabrics" value={overview ? formatNumber(overview.fabrics, 0) : '—'} icon={<Icon d={ICONS.fabrics} />} tone="blue" />
        <StatCard label="Total stock" value={overview ? meters(overview.totalMeters) : '—'} hint="All fabrics, all rolls" icon={<Icon d={ICONS.meters} />} tone="green" />
        <StatCard
          label="Low stock"
          value={overview ? formatNumber(overview.lowStock, 0) : '—'}
          hint={threshold === null ? 'No low-stock level set' : `Below ${meters(threshold)} · ${filters.lowStock ? 'showing only these' : 'tap to show'}`}
          icon={<Icon d={ICONS.low} />}
          tone={overview?.lowStock ? 'red' : 'gray'}
          active={filters.lowStock}
          onClick={threshold === null ? undefined : () => updateFilter('lowStock', !filters.lowStock)}
        />
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="stock-search" className="mb-1 block text-sm font-medium text-gray-700">Search</label>
            <input
              id="stock-search"
              type="search"
              value={searchInput}
              maxLength={100}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by name or code…"
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <Dropdown label="Status" options={STATUS_OPTIONS} value={filters.status} onChange={(v) => updateFilter('status', v || 'all')} />
          <Dropdown label="Sort by" options={SORT_OPTIONS} value={filters.sortBy} onChange={(v) => updateFilter('sortBy', v || 'precedence')} />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Switch
            size="sm"
            label="Low stock only"
            checked={filters.lowStock}
            disabled={threshold === null}
            onChange={(e) => updateFilter('lowStock', e.target.checked)}
          />
          <Button variant="ghost" size="sm" onClick={clearFilters} disabled={!hasFilters}>Clear filters</Button>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white">
        {loadError ? (
          <EmptyState title="Could not load the stock" description={loadError} action={<Button variant="outline" onClick={reload}>Try again</Button>} />
        ) : (
          <Table
            columns={columns}
            data={data?.fabrics || []}
            keyField="_id"
            actions={actions}
            loading={loading}
            loadingComponent={<div className="flex justify-center py-10"><Spinner /></div>}
            emptyComponent={(
              <EmptyState
                size="sm"
                title={hasFilters ? 'No fabric matches your filters' : 'No fabrics yet'}
                description={hasFilters ? 'Try changing or clearing the filters.' : 'Add fabrics in Fabric Master - their stock shows here.'}
              />
            )}
            caption="Fabric stock"
            renderMobileCard={(row) => (
              <div className="space-y-2">
                <FabricCell row={row} />
                <StockBySize fabric={row} />
              </div>
            )}
          />
        )}
        {pagination && pagination.total > 0 && !loadError && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 px-4 py-3">
            <span className="text-sm text-gray-500">
              {(pagination.page - 1) * pagination.limit + 1}–{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}
            </span>
            <div className="flex flex-wrap items-center gap-3">
              <Dropdown size="sm" options={PAGE_SIZE_OPTIONS} value={String(pageSize)} onChange={(v) => { setPageSize(Number(v) || 10); setPage(1); }} />
              <Pagination currentPage={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} size="sm" />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Fabric Stock</h1>
        <p className="text-sm text-gray-500">Every roll of every fabric - increase, decrease, adjust, and the full history.</p>
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { key: 'stock', label: 'Stock', content: stockTab },
          { key: 'history', label: 'History', content: <StockHistoryView fabricOptions={fabricOptions} reloadKey={reloadKey} /> },
        ]}
      />

      {dialog?.kind === 'increase' && data && (
        <IncreaseStockModal
          fabric={dialog.fabric}
          rollSizes={data.rollSizes}
          reasons={data.reasons.increase}
          lowStockThreshold={threshold}
          canOpenCompanySettings={settingsAccess.isAvailable}
          onDone={handleDone}
          onClose={() => setDialog(null)}
        />
      )}
      {(dialog?.kind === 'decrease' || dialog?.kind === 'adjust') && data && (
        <RollChangeModal
          mode={dialog.kind}
          fabric={dialog.fabric}
          reasons={data.reasons.decrease}
          lowStockThreshold={threshold}
          onDone={handleDone}
          onClose={() => setDialog(null)}
        />
      )}
      <Modal
        isOpen={dialog?.kind === 'history'}
        onClose={() => setDialog(null)}
        placement="right"
        size="xl"
        title={dialog?.kind === 'history' ? `Stock history · ${dialog.fabric.name}` : ''}
      >
        {dialog?.kind === 'history' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3">
              <StockBySize fabric={dialog.fabric} />
            </div>
            <StockHistoryView fabricId={dialog.fabric._id} reloadKey={reloadKey} />
          </div>
        )}
      </Modal>
    </div>
  );
};

export default FabricStockPage;
