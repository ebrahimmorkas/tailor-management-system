import { meters, rollsText } from '../stockFormat';

const Arrow = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true">
    <path d="M4 10h12m-4-4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/**
 * The live "before -> after" of a stock change, shown in the modals.
 * @param {{ meters, rolls }} props.before
 * @param {{ meters, rolls }} props.after
 * @param {number|null} [props.lowStockThreshold] - after below it = red
 */
const BeforeAfter = ({ before, after, lowStockThreshold = null }) => {
  const change = Math.round((after.meters - before.meters) * 100) / 100;
  const low = lowStockThreshold !== null && after.meters < lowStockThreshold;
  return (
    <div className="rounded-xl border border-gray-200 bg-gray-50 p-3" aria-live="polite">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500">Stock of this fabric</p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div>
          <p className="text-base font-semibold tabular-nums text-gray-700">{meters(before.meters)}</p>
          <p className="text-xs text-gray-500">{rollsText(before.rolls)}</p>
        </div>
        <Arrow />
        <div>
          <p className={`text-base font-semibold tabular-nums ${low ? 'text-red-700' : 'text-gray-900'}`}>{meters(after.meters)}</p>
          <p className="text-xs text-gray-500">{rollsText(after.rolls)}</p>
        </div>
        <span
          className={`ml-auto rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums ${
            change > 0 ? 'bg-green-100 text-green-800' : change < 0 ? 'bg-red-100 text-red-800' : 'bg-gray-200 text-gray-700'
          }`}
        >
          {change > 0 ? '+' : change < 0 ? '−' : ''}{meters(Math.abs(change))}
        </span>
      </div>
      {low && <p className="mt-2 text-xs font-medium text-red-700">This will be below your low-stock level ({meters(lowStockThreshold)}).</p>}
    </div>
  );
};

export default BeforeAfter;
