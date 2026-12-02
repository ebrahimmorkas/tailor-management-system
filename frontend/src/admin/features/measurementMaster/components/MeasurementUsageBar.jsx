import ProgressBar from '../../../../components/common/ProgressBar/ProgressBar';

const barColor = (percent) => {
  if (percent >= 100) return 'red';
  if (percent >= 80) return 'yellow';
  return 'green';
};

/**
 * How many measurements this vendor has created (active + inactive) out of
 * the plan limit. usage.limit null = unlimited (no bar, just the count).
 *
 * @param {{ used: number, limit: number|null, remaining: number|null }|null} props.usage
 */
const MeasurementUsageBar = ({ usage }) => {
  if (!usage) return null;
  const { used, limit, remaining } = usage;

  if (limit === null) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-4">
        <p className="text-sm text-gray-700">
          <span className="font-semibold text-gray-900">{used}</span> measurement{used === 1 ? '' : 's'} created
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
          <span className="font-semibold text-gray-900">{used}</span> of {limit} measurements created
        </p>
        <p className={`text-xs font-medium ${remaining === 0 ? 'text-red-600' : 'text-gray-500'}`}>
          {remaining === 0 ? 'Limit reached' : `${remaining} remaining`}
        </p>
      </div>
      <ProgressBar value={used} max={Math.max(limit, 1)} color={barColor(percent)} label={`${percent}%`} />
    </div>
  );
};

export default MeasurementUsageBar;
