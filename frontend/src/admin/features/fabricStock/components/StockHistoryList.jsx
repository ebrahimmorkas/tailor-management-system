import { useState } from 'react';
import Badge from '../../../../components/common/Badge/Badge';
import { formatNumber } from '../../../../utils/number';
import { formatZonedDate, formatZonedDateTime } from '../../../../utils/zonedDate';
import { ENTRY_TYPES, meters, rollsText, signedMeters } from '../stockFormat';

const LINES_SHOWN = 4;

const sameDay = (a, b) => formatZonedDate(a) === formatZonedDate(b);

const TypeIcon = ({ type }) => {
  const path = {
    opening: 'M12 4.5v15m7.5-7.5h-15',
    increase: 'M12 19.5v-15m0 0l-6.75 6.75M12 4.5l6.75 6.75',
    decrease: 'M12 4.5v15m0 0l6.75-6.75M12 19.5l-6.75-6.75',
    adjustment: 'M10.5 6h9.75M10.5 6a1.5 1.5 0 11-3 0m3 0a1.5 1.5 0 10-3 0M3.75 6H7.5m3 12h9.75m-9.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-3.75 0H7.5m9-6h3.75m-3.75 0a1.5 1.5 0 01-3 0m3 0a1.5 1.5 0 00-3 0m-9.75 0h9.75',
  }[type];
  return (
    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
  );
};

const ICON_TONE = {
  blue: 'bg-blue-100 text-blue-700',
  green: 'bg-green-100 text-green-700',
  red: 'bg-red-100 text-red-700',
  amber: 'bg-amber-100 text-amber-700',
};
const BADGE_TONE = { blue: 'blue', green: 'green', red: 'red', amber: 'yellow' };

const EntryLines = ({ entry }) => {
  const [expanded, setExpanded] = useState(false);
  if (entry.newRolls.length) {
    return (
      <ul className="flex flex-wrap gap-1.5">
        {entry.newRolls.map((group) => (
          <li key={group.rollSize} className="rounded-md bg-gray-100 px-2 py-0.5 text-xs tabular-nums text-gray-700">
            {group.count} × {formatNumber(group.rollSize)} m
            <span className="text-gray-500"> (#{group.fromNumber}{group.toNumber !== group.fromNumber ? `–#${group.toNumber}` : ''})</span>
          </li>
        ))}
      </ul>
    );
  }
  const lines = expanded ? entry.lines : entry.lines.slice(0, LINES_SHOWN);
  return (
    <div>
      <ul className="space-y-0.5">
        {lines.map((line) => (
          <li key={line.rollNumber} className="text-xs tabular-nums text-gray-600">
            <span className="font-mono font-semibold text-gray-800">#{line.rollNumber}</span> ({formatNumber(line.rollSize)} m roll):{' '}
            {formatNumber(line.metersBefore)} m → <span className="font-medium text-gray-900">{formatNumber(line.metersAfter)} m</span>
            {line.metersAfter <= 0 ? <span className="text-gray-500"> · used up</span> : null}
          </li>
        ))}
      </ul>
      {entry.lines.length > LINES_SHOWN && (
        <button type="button" onClick={() => setExpanded((v) => !v)} className="mt-1 text-xs font-medium text-blue-600 hover:text-blue-800">
          {expanded ? 'Show less' : `Show all ${entry.lines.length} rolls`}
        </button>
      )}
    </div>
  );
};

/**
 * A stock history timeline: one card per entry (type, reason, change,
 * before -> after, the rolls it touched, note, who and when).
 *
 * @param {Array} props.entries - from getStockHistory
 * @param {boolean} [props.showFabric] - show which fabric (the all-fabrics history)
 */
const StockHistoryList = ({ entries, showFabric = false }) => (
  <ol className="relative space-y-3">
    {entries.map((entry) => {
      const type = ENTRY_TYPES[entry.type] || ENTRY_TYPES.adjustment;
      return (
        <li key={entry._id} className="flex gap-3">
          <span className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${ICON_TONE[type.tone]}`}>
            <TypeIcon type={entry.type} />
          </span>
          <div className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={BADGE_TONE[type.tone]} size="sm">{type.label}</Badge>
                  {entry.reasonLabel && <span className="text-sm text-gray-700">{entry.reasonLabel}</span>}
                </div>
                {showFabric && (
                  <p className="mt-1 truncate text-sm font-medium text-gray-900">
                    {entry.fabricName} <span className="font-mono text-xs font-normal text-gray-500">{entry.fabricCode}</span>
                  </p>
                )}
              </div>
              <div className="text-right">
                <p className={`text-base font-semibold tabular-nums ${entry.metersChange > 0 ? 'text-green-700' : entry.metersChange < 0 ? 'text-red-700' : 'text-gray-700'}`}>
                  {signedMeters(entry.metersChange)}
                </p>
                <p className="text-xs tabular-nums text-gray-500">
                  {meters(entry.before.meters)} → {meters(entry.after.meters)} · {rollsText(entry.after.rolls)}
                </p>
              </div>
            </div>
            <div className="mt-2"><EntryLines entry={entry} /></div>
            {entry.note && <p className="mt-2 rounded-lg bg-gray-50 px-2.5 py-1.5 text-sm text-gray-700 break-words">{entry.note}</p>}
            <p className="mt-2 text-xs text-gray-500">
              {entry.userName || 'Unknown user'} · {formatZonedDate(entry.entryDate)}
              {!sameDay(entry.entryDate, entry.recordedAt)
                ? <> · recorded {formatZonedDateTime(entry.recordedAt)}</>
                : <> · {formatZonedDateTime(entry.recordedAt).split(', ').slice(-1)[0]}</>}
            </p>
          </div>
        </li>
      );
    })}
  </ol>
);

export default StockHistoryList;
