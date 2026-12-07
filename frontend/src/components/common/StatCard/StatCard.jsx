/**
 * One figure in a row of summary cards (e.g. "Total meters 1,250"). Optional
 * tone colours the value; onClick makes the whole card a button (e.g. "Low
 * stock: 3" applies that filter), and `active` marks it as the applied one.
 *
 * @param {string} props.label
 * @param {React.ReactNode} props.value
 * @param {string} [props.hint] - small text under the value
 * @param {React.ReactNode} [props.icon]
 * @param {'gray'|'blue'|'green'|'red'|'amber'} [props.tone='gray']
 * @param {Function} [props.onClick]
 * @param {boolean} [props.active]
 */
const TONES = {
  gray: { icon: 'bg-gray-100 text-gray-600', value: 'text-gray-900' },
  blue: { icon: 'bg-blue-50 text-blue-600', value: 'text-gray-900' },
  green: { icon: 'bg-green-50 text-green-600', value: 'text-gray-900' },
  red: { icon: 'bg-red-50 text-red-600', value: 'text-red-700' },
  amber: { icon: 'bg-amber-50 text-amber-600', value: 'text-amber-800' },
};

const StatCard = ({ label, value, hint = '', icon = null, tone = 'gray', onClick, active = false }) => {
  const colours = TONES[tone] || TONES.gray;
  const body = (
    <>
      {icon && <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${colours.icon}`}>{icon}</span>}
      <span className="min-w-0 text-left">
        <span className="block truncate text-xs font-medium uppercase tracking-wide text-gray-500">{label}</span>
        <span className={`block truncate text-xl font-semibold tabular-nums ${colours.value}`}>{value}</span>
        {hint && <span className="block truncate text-xs text-gray-500">{hint}</span>}
      </span>
    </>
  );
  const classes = `flex w-full items-center gap-3 rounded-xl border bg-white p-4 ${active ? 'border-blue-400 ring-2 ring-blue-100' : 'border-gray-200'}`;
  if (!onClick) return <div className={classes}>{body}</div>;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`${classes} transition-colors hover:border-blue-300 hover:bg-blue-50/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`}
    >
      {body}
    </button>
  );
};

export default StatCard;
