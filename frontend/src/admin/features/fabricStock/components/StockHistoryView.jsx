import { useEffect, useState } from 'react';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import Button from '../../../../components/common/Buttons/Button';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import Pagination from '../../../../components/common/Pagination/Pagination';
import * as stockApi from '../api/fabricStockApi';
import StockHistoryList from './StockHistoryList';
import { ENTRY_TYPES } from '../stockFormat';

const TYPE_OPTIONS = [{ value: 'all', label: 'All types' }, ...Object.entries(ENTRY_TYPES).map(([value, { label }]) => ({ value, label }))];
const DEFAULT_FILTERS = { type: 'all', userId: 'all', fabricId: 'all', fromDate: null, toDate: null };
const PAGE_SIZE = 20;

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
const endOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);

/**
 * Stock history with filters (type, user, entry-date range and - unless
 * fixed to one fabric - fabric) and pagination. Used for one fabric (the
 * History panel) and for every fabric (the History tab).
 *
 * @param {string} [props.fabricId] - fixed to this fabric (no fabric filter)
 * @param {Array<{ value, label }>} [props.fabricOptions] - for the fabric filter (all-fabrics view)
 * @param {number} [props.reloadKey] - change to load again (after a stock change)
 */
const StockHistoryView = ({ fabricId = null, fabricOptions = [], reloadKey = 0 }) => {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [users, setUsers] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    stockApi.getStockHistoryUsers(controller.signal)
      .then((result) => setUsers(result.users))
      .catch(() => {});
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    stockApi.getStockHistory({
      page,
      limit: PAGE_SIZE,
      fabricId: fabricId || (filters.fabricId !== 'all' ? filters.fabricId : undefined),
      type: filters.type !== 'all' ? filters.type : undefined,
      userId: filters.userId !== 'all' ? filters.userId : undefined,
      fromDate: filters.fromDate ? startOfDay(filters.fromDate).toISOString() : undefined,
      toDate: filters.toDate ? endOfDay(filters.toDate).toISOString() : undefined,
    }, controller.signal)
      .then(setData)
      .catch((err) => {
        if (err?.name !== 'AbortError') setError(err.message || 'Could not load the history.');
      });
    return () => controller.abort();
  }, [fabricId, filters, page, reloadKey]);

  const update = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPage(1);
  };
  const hasFilters = filters.type !== 'all' || filters.userId !== 'all' || filters.fabricId !== 'all' || filters.fromDate || filters.toDate;
  const userOptions = [{ value: 'all', label: 'Everyone' }, ...users.map((user) => ({ value: user._id, label: user.name }))];

  return (
    <div className="space-y-4">
      <div className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${fabricId ? '' : 'lg:grid-cols-3'}`}>
        {!fabricId && (
          <Dropdown
            label="Fabric"
            searchable
            options={[{ value: 'all', label: 'All fabrics' }, ...fabricOptions]}
            value={filters.fabricId}
            onChange={(v) => update('fabricId', v || 'all')}
          />
        )}
        <Dropdown label="Type" options={TYPE_OPTIONS} value={filters.type} onChange={(v) => update('type', v || 'all')} />
        <Dropdown label="By" options={userOptions} value={filters.userId} onChange={(v) => update('userId', v || 'all')} />
        <DatePicker label="From" value={filters.fromDate || undefined} maxDate={filters.toDate || undefined} onChange={(d) => update('fromDate', d)} />
        <DatePicker label="To" value={filters.toDate || undefined} minDate={filters.fromDate || undefined} onChange={(d) => update('toDate', d)} />
        <div className="flex items-end">
          <Button variant="outline" fullWidth disabled={!hasFilters} onClick={() => { setFilters(DEFAULT_FILTERS); setPage(1); }}>Clear filters</Button>
        </div>
      </div>

      {error ? (
        <EmptyState title="Could not load the history" description={error} />
      ) : !data ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : data.entries.length === 0 ? (
        <EmptyState size="sm" title={hasFilters ? 'No entries match your filters' : 'No stock changes yet'} description={hasFilters ? 'Try changing or clearing the filters.' : ''} />
      ) : (
        <>
          <StockHistoryList entries={data.entries} showFabric={!fabricId} />
          {data.pagination.totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-gray-500">
                {(data.pagination.page - 1) * data.pagination.limit + 1}–{Math.min(data.pagination.page * data.pagination.limit, data.pagination.total)} of {data.pagination.total}
              </span>
              <Pagination currentPage={data.pagination.page} totalPages={data.pagination.totalPages} onPageChange={setPage} size="sm" />
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default StockHistoryView;
