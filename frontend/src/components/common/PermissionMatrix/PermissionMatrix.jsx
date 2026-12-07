const TONES = {
  // Colour of a ticked box / the ring around an unticked one, by where the
  // permission comes from (the consumer decides; null = neutral).
  default: { box: 'accent-blue-600', cell: '' },
  inherited: { box: 'accent-sky-600', cell: 'bg-sky-50' },
  added: { box: 'accent-emerald-600', cell: 'bg-emerald-50' },
  removed: { box: 'accent-red-600', cell: 'bg-red-50' },
};

const toneOf = (tone) => TONES[tone] || TONES.default;

const Box = ({ checked, indeterminate = false, disabled, tone, label, onChange }) => (
  <input
    type="checkbox"
    className={`h-4 w-4 cursor-pointer rounded border-gray-300 disabled:cursor-not-allowed disabled:opacity-50 ${toneOf(tone).box}`}
    checked={checked}
    disabled={disabled}
    aria-label={label}
    ref={(element) => {
      if (element) element.indeterminate = indeterminate && !checked;
    }}
    onChange={(event) => onChange(event.target.checked)}
  />
);

/**
 * A modules x permissions grid of checkboxes - a table on wider screens, one
 * card per row on phones. Holds no state: the parent says what every box
 * shows and gets every change, so any module (roles, users, ...) can use it.
 *
 * @param {Array<{ key: string, label: string }>} props.permissions - the columns, in order
 * @param {Array<{ key: string, label: string, availablePermissions: string[] }>} props.rows
 *   - one row per module; a column not in availablePermissions shows "—"
 * @param {(row, permissionKey) => { checked: boolean, disabled?: boolean, tone?: 'inherited'|'added'|'removed', title?: string }} props.getCellState
 * @param {(row, permissionKey, checked: boolean) => void} props.onToggle
 * @param {(row, checked: boolean) => void} [props.onToggleRow] - adds a "whole row" box before the label
 * @param {(row) => React.ReactNode} [props.renderRowBadge] - next to the row label (e.g. "From role")
 * @param {(row) => React.ReactNode} [props.renderRowDetails] - under the row (e.g. an expiry date)
 * @param {boolean} [props.readOnly] - every box disabled
 * @param {string} [props.caption] - accessible name of the grid
 * @param {string} [props.emptyText]
 */
const PermissionMatrix = ({
  permissions: allPermissions = [],
  rows = [],
  getCellState,
  onToggle,
  onToggleRow,
  renderRowBadge,
  renderRowDetails,
  readOnly = false,
  caption = 'Permissions',
  emptyText = 'Nothing to show.',
}) => {
  if (rows.length === 0) {
    return <p className="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500">{emptyText}</p>;
  }

  // Only the columns at least one row can use - a permission that belongs to
  // a single module (e.g. Increase stock) adds no empty column elsewhere.
  const permissions = allPermissions.filter((permission) => rows.some((row) => row.availablePermissions.includes(permission.key)));

  const cellsOf = (row) => permissions.map((permission) => {
    const available = row.availablePermissions.includes(permission.key);
    const state = available ? getCellState(row, permission.key) : null;
    return { permission, available, state };
  });

  const rowToggle = (row, cells) => {
    const usable = cells.filter((cell) => cell.available);
    const editable = usable.filter((cell) => !cell.state.disabled);
    const checkedCount = usable.filter((cell) => cell.state.checked).length;
    return {
      checked: usable.length > 0 && checkedCount === usable.length,
      indeterminate: checkedCount > 0 && checkedCount < usable.length,
      disabled: readOnly || editable.length === 0,
      onChange: (checked) => onToggleRow(row, checked),
    };
  };

  return (
    <div>
      {/* Tablet / desktop: a table */}
      <div className="hidden overflow-x-auto rounded-lg border border-gray-200 md:block">
        <table className="min-w-full text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-medium">Module</th>
              {permissions.map((permission) => (
                <th key={permission.key} scope="col" className="whitespace-nowrap px-2 py-2 text-center font-medium">{permission.label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 bg-white">
            {rows.map((row) => {
              const cells = cellsOf(row);
              const toggle = onToggleRow ? rowToggle(row, cells) : null;
              const details = renderRowDetails?.(row);
              return [
                <tr key={row.key} className="align-middle">
                  <th scope="row" className="px-3 py-2 text-left font-normal">
                    <div className="flex flex-wrap items-center gap-2">
                      {toggle && <Box {...toggle} label={`All permissions for ${row.label}`} />}
                      <span className="font-medium text-gray-900">{row.label}</span>
                      {renderRowBadge?.(row)}
                    </div>
                  </th>
                  {cells.map(({ permission, available, state }) => (
                    <td key={permission.key} className={`px-2 py-2 text-center ${available ? toneOf(state.tone).cell : ''}`} title={state?.title}>
                      {available ? (
                        <Box
                          checked={state.checked}
                          disabled={readOnly || state.disabled}
                          tone={state.tone}
                          label={`${permission.label} - ${row.label}`}
                          onChange={(checked) => onToggle(row, permission.key, checked)}
                        />
                      ) : (
                        <span className="text-gray-300" aria-label="Not available">—</span>
                      )}
                    </td>
                  ))}
                </tr>,
                details ? (
                  <tr key={`${row.key}-details`} className="bg-gray-50/60">
                    <td colSpan={permissions.length + 1} className="px-3 py-2">{details}</td>
                  </tr>
                ) : null,
              ];
            })}
          </tbody>
        </table>
      </div>

      {/* Phone: one card per row */}
      <ul className="space-y-3 md:hidden" aria-label={caption}>
        {rows.map((row) => {
          const cells = cellsOf(row).filter((cell) => cell.available);
          const toggle = onToggleRow ? rowToggle(row, cellsOf(row)) : null;
          const details = renderRowDetails?.(row);
          return (
            <li key={row.key} className="rounded-lg border border-gray-200 bg-white p-3">
              <div className="flex flex-wrap items-center gap-2">
                {toggle && <Box {...toggle} label={`All permissions for ${row.label}`} />}
                <span className="font-medium text-gray-900">{row.label}</span>
                {renderRowBadge?.(row)}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {cells.map(({ permission, state }) => (
                  <label
                    key={permission.key}
                    className={`flex items-center gap-2 rounded-md border border-gray-100 px-2 py-1.5 text-sm text-gray-700 ${toneOf(state.tone).cell}`}
                    title={state.title}
                  >
                    <Box
                      checked={state.checked}
                      disabled={readOnly || state.disabled}
                      tone={state.tone}
                      label={`${permission.label} - ${row.label}`}
                      onChange={(checked) => onToggle(row, permission.key, checked)}
                    />
                    {permission.label}
                  </label>
                ))}
              </div>
              {details && <div className="mt-3 border-t border-gray-100 pt-3">{details}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default PermissionMatrix;
