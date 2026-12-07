import Badge from '../../../../components/common/Badge/Badge';
import { formatNumber } from '../../../../utils/number';
import { meters, rollsText, rollMix } from '../stockFormat';

/**
 * A fabric's stock: total meters + rolls (with a "Low stock" badge), and one
 * chip per roll size ("30 m · 4 rolls (1 open) · 116 m"). A size the vendor
 * no longer offers is amber. stockUnlimited = stock is not tracked for this
 * vendor (shown as "Unlimited").
 *
 * @param {Object} props.fabric - { stock, totalMeters, totalRolls, isLowStock, stockUnlimited }
 * @param {boolean} [props.compact] - chips without the meters of each size
 */
const StockBySize = ({ fabric, compact = false }) => {
  if (fabric.stockUnlimited) return <Badge variant="blue" size="sm">Unlimited</Badge>;
  if (!fabric.stock?.length) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-400">No stock</span>
        {fabric.isLowStock && <Badge variant="red" size="sm" dot>Low stock</Badge>}
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-semibold tabular-nums text-gray-900">{meters(fabric.totalMeters)}</span>
        <span className="text-xs text-gray-500">· {rollsText(fabric.totalRolls)}</span>
        {fabric.isLowStock && <Badge variant="red" size="sm" dot>Low stock</Badge>}
      </div>
      <ul className="flex flex-wrap gap-1">
        {fabric.stock.map((row) => (
          <li
            key={row.rollSize}
            title={`${formatNumber(row.rollSize)} m rolls: ${rollMix(row)}, ${meters(row.meters)} left${row.isOffered ? '' : ' - this size is no longer offered'}`}
            className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${row.isOffered ? 'bg-gray-100 text-gray-700' : 'bg-amber-100 text-amber-800'}`}
          >
            <span className="font-semibold">{formatNumber(row.rollSize)} m</span>
            {' · '}{rollsText(row.rolls)}{row.openRolls ? ` (${row.openRolls} open)` : ''}
            {!compact && <> · {meters(row.meters)}</>}
          </li>
        ))}
      </ul>
    </div>
  );
};

export default StockBySize;
