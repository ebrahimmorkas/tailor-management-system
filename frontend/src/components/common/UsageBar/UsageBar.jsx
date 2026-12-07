import ProgressBar from '../ProgressBar/ProgressBar';

const barColor = (percent) => {
  if (percent >= 100) return 'red';
  if (percent >= 80) return 'yellow';
  return 'green';
};

/**
 * How many records exist (active + inactive) out of a plan limit.
 * usage.limit null = unlimited (no bar, just the count).
 *
 * @param {{ used: number, limit: number|null, remaining: number|null }|null} props.usage
 * @param {string} props.singular - e.g. "type"
 * @param {string} props.plural - e.g. "types"
 * @param {boolean} [props.compact] - one line, no card (e.g. inside an expanded row)
 * @param {string} [props.context] - what the count is, after the noun (default "created";
 *   e.g. "taken this month" for a monthly limit)
 */
const UsageBar = ({ usage, singular, plural, compact = false, context = 'created' }) => {
  if (!usage) return null;
  const { used, limit, remaining } = usage;
  const noun = used === 1 ? singular : plural;

  if (compact) {
    return (
      <p className="text-xs text-gray-500">
        {limit === null
          ? `${used} ${noun}`
          : `${used} of ${limit} ${plural}${remaining === 0 ? ' · limit reached' : ''}`}
      </p>
    );
  }

  if (limit === null) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <p className="text-sm text-gray-700">
          <span className="font-semibold text-gray-900">{used}</span> {noun} {context}
          <span className="text-gray-400"> · unlimited plan</span>
        </p>
      </div>
    );
  }

  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm text-gray-700">
          <span className="font-semibold text-gray-900">{used}</span> of {limit} {plural} {context}
        </p>
        <p className={`text-xs font-medium ${remaining === 0 ? 'text-red-600' : 'text-gray-500'}`}>
          {remaining === 0 ? 'Limit reached' : `${remaining} remaining`}
        </p>
      </div>
      <ProgressBar value={used} max={Math.max(limit, 1)} color={barColor(percent)} label={`${percent}%`} />
    </div>
  );
};

export default UsageBar;
