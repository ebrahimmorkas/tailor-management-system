import Spinner from '../Spinner/Spinner';

const TONES = {
  warning: 'bg-yellow-50 text-yellow-900 ring-yellow-200',
  danger: 'bg-red-50 text-red-900 ring-red-200',
  info: 'bg-blue-50 text-blue-900 ring-blue-200',
};

/**
 * "These records are linked to what you are about to change" - shown inside a
 * confirmation (deactivate / delete / ...) before the action runs. It never
 * blocks anything; it only informs. Works for any module: users holding a
 * designation, orders using a flow, ...
 *
 * @param {boolean} [props.loading] - the lookup is still running
 * @param {string} [props.loadingText] - e.g. "Checking who has this designation…"
 * @param {string} [props.error] - the lookup failed (the action can still go ahead)
 * @param {string} [props.errorText] - e.g. "Could not check which users have it"
 * @param {number|null} props.count - how many records are linked (null = not loaded)
 * @param {string[]} [props.names] - the first few of them, already in display order
 * @param {string} props.singular - e.g. "user"
 * @param {string} props.plural - e.g. "users"
 * @param {string} props.consequence - what happens to them, finishing the sentence
 *   "3 users have this designation and …" (e.g. "will lose it.")
 * @param {string} [props.emptyText] - shown when count is 0
 * @param {'warning'|'danger'|'info'} [props.tone]
 */
const AffectedRecordsNotice = ({
  loading = false,
  loadingText = 'Checking…',
  error = '',
  errorText = 'Could not check the linked records',
  count = null,
  names = [],
  singular,
  plural,
  consequence,
  emptyText = '',
  tone = 'warning',
}) => {
  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500" role="status">
        <Spinner size="sm" /> {loadingText}
      </div>
    );
  }
  if (error) {
    return (
      <p className="rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-800" role="alert">
        {errorText} ({error}).
      </p>
    );
  }
  if (count === null || count === undefined) return null;
  if (count === 0) return emptyText ? <p className="text-sm text-gray-600">{emptyText}</p> : null;

  const more = Math.max(count - names.length, 0);
  return (
    <div className={`space-y-1 rounded-lg px-3 py-2 text-sm ring-1 ring-inset ${TONES[tone] || TONES.warning}`} role="alert">
      <p>
        <span className="font-semibold">{count}</span> {count === 1 ? singular : plural} {consequence}
      </p>
      {names.length > 0 && (
        <p className="break-words opacity-90">
          {names.join(', ')}
          {more > 0 && ` and ${more} more`}
        </p>
      )}
    </div>
  );
};

export default AffectedRecordsNotice;
