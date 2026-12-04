import Badge from '../../../../components/common/Badge/Badge';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import { dateToDay, dayToDate, formatDay } from '../accessModel';

/**
 * The roles a user can be given: tick a role to give it, and optionally pick
 * the last day it works. An inactive role cannot be newly given (one the user
 * already has stays, giving nothing until it is active again).
 *
 * @param {Array<{ roleId, roleName, status, modules }>} props.roles - every role of the vendor
 * @param {Map<string, { expiryDay: string }>} props.selected - roleId -> selection
 * @param {Set<string>} props.originalRoleIds - roles the user had when the form opened
 * @param {string} props.today - "YYYY-MM-DD" (vendor's timezone)
 * @param {(roleId) => boolean} props.canGive - whether the signed-in user may give this role
 * @param {(roleId, checked: boolean) => void} props.onToggle
 * @param {(roleId, expiryDay: string) => void} props.onExpiryChange
 * @param {boolean} [props.readOnly]
 */
const RoleAssignmentList = ({ roles, selected, originalRoleIds, today, canGive, onToggle, onExpiryChange, readOnly = false }) => {
  if (roles.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500">
        No roles yet - create them in Role Master, or give permissions directly below.
      </p>
    );
  }

  return (
    <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
      {roles.map((role) => {
        const isSelected = selected.has(role.roleId);
        const hadIt = originalRoleIds.has(role.roleId);
        const isInactive = role.status !== 'A';
        const expiryDay = selected.get(role.roleId)?.expiryDay || '';
        const isExpired = isSelected && !!expiryDay && expiryDay < today;
        const blockedReason = !hadIt && isInactive
          ? 'This role is inactive in Role Master.'
          : !hadIt && !canGive(role.roleId)
            ? 'This role has permissions you do not have yourself.'
            : '';
        const inputId = `user-role-${role.roleId}`;

        return (
          <li
            key={role.roleId}
            className={`rounded-lg border p-3 transition-colors ${isSelected ? 'border-blue-300 bg-blue-50/40' : 'border-gray-200 bg-white'}`}
          >
            <div className="flex items-start gap-3">
              <input
                id={inputId}
                type="checkbox"
                className="mt-0.5 h-4 w-4 cursor-pointer rounded border-gray-300 accent-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
                checked={isSelected}
                disabled={readOnly || (!isSelected && !!blockedReason)}
                onChange={(e) => onToggle(role.roleId, e.target.checked)}
              />
              <label htmlFor={inputId} className="min-w-0 flex-1 cursor-pointer">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-gray-900 break-words">{role.roleName}</span>
                  {isInactive && <Badge size="sm" variant="gray">Inactive</Badge>}
                  {isExpired && <Badge size="sm" variant="red">Expired {formatDay(expiryDay)}</Badge>}
                </span>
                <span className="mt-0.5 block text-xs text-gray-500">
                  {role.modules.length === 0
                    ? 'No modules in this role'
                    : `${role.modules.length} module${role.modules.length === 1 ? '' : 's'}`}
                  {blockedReason && !isSelected ? ` · ${blockedReason}` : ''}
                  {isSelected && isInactive ? ' · gives no access while inactive' : ''}
                </span>
              </label>
            </div>
            {isSelected && (
              <div className="mt-3 sm:pl-7">
                <DatePicker
                  label="Access until (optional)"
                  value={expiryDay || undefined}
                  minDate={dayToDate(today)}
                  disabled={readOnly}
                  helperText={expiryDay ? `Works until the end of ${formatDay(expiryDay)}.` : 'No end date - works until removed.'}
                  onChange={(date) => onExpiryChange(role.roleId, dateToDay(date))}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

export default RoleAssignmentList;
