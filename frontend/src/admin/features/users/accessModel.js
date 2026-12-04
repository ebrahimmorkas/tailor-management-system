import { sortPermissions } from '../../modules/permissions';

// ---------------------------------------------------------------------------
// The user form's access model (pure functions - no React).
//
// What the user ends up with in a module is
//     (what their selected roles give - what is removed for them) + extras
// so the form keeps the owner's DECISIONS, per module code:
//   extras  - permissions given directly (outside a role)
//   revoked - permissions a role gives that are taken away for this user
// and works the ticked boxes out from them. Changing the roles therefore
// never loses a decision. Mirrors backend services/userAccessService.js.
// ---------------------------------------------------------------------------

const EMPTY = new Set();

/** A Date from a "YYYY-MM-DD" day (local midnight - for the date picker). */
export const dayToDate = (day) => {
  if (!day) return null;
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
};

/** "YYYY-MM-DD" of the calendar day picked in the date picker. */
export const dateToDay = (date) => {
  if (!date) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** "12 Dec 2026" for a "YYYY-MM-DD" day. */
export const formatDay = (day) => {
  const date = dayToDate(day);
  return date ? date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

const isPast = (day, today) => !!day && day < today;

/**
 * Whether a selected role gives access in this form right now: active in
 * Role Master and not expired (a past date only stays when it was already
 * stored - it cannot be newly chosen).
 */
export const isRoleGiving = (role, selection, today) => !!role && role.status === 'A' && !isPast(selection?.expiryDay, today);

/**
 * What the selected roles give, per module code.
 * @param {Map<string, { expiryDay: string }>} selectedRoles - roleId -> selection
 * @param {Map<string, Object>} rolesById - from the form options
 * @returns {Map<string, Set<string>>}
 */
export const grantedByRoles = (selectedRoles, rolesById, today) => {
  const granted = new Map();
  selectedRoles.forEach((selection, roleId) => {
    const role = rolesById.get(roleId);
    if (!isRoleGiving(role, selection, today)) return;
    role.modules.forEach(({ moduleCode, permissions }) => {
      if (!granted.has(moduleCode)) granted.set(moduleCode, new Set());
      permissions.forEach((permission) => granted.get(moduleCode).add(permission));
    });
  });
  return granted;
};

/** The ticked permissions of one module. */
export const effectiveOf = (code, granted, decisions) => {
  const result = new Set(granted.get(code) || EMPTY);
  (decisions.revoked[code] || EMPTY).forEach((permission) => result.delete(permission));
  (decisions.extras[code] || EMPTY).forEach((permission) => result.add(permission));
  if (result.size > 0 && !result.has('view')) result.add('view');
  return result;
};

/** The extra permissions that matter (not already given by a role). */
export const extrasOf = (code, granted, decisions) => {
  const fromRoles = granted.get(code) || EMPTY;
  return [...(decisions.extras[code] || EMPTY)].filter((permission) => !fromRoles.has(permission));
};

/** The removed role permissions that matter (the roles still give them). */
export const revokedOf = (code, granted, decisions) => {
  const fromRoles = granted.get(code) || EMPTY;
  return [...(decisions.revoked[code] || EMPTY)].filter((permission) => fromRoles.has(permission));
};

/**
 * Ticks / unticks one permission and returns the new decisions. Any
 * permission ticks View too; unticking View unticks the whole module.
 */
export const togglePermission = (decisions, code, permission, checked, granted, availablePermissions) => {
  const extras = new Set(decisions.extras[code] || EMPTY);
  const revoked = new Set(decisions.revoked[code] || EMPTY);
  const fromRoles = granted.get(code) || EMPTY;

  const set = (key, on) => {
    if (on) {
      revoked.delete(key);
      if (!fromRoles.has(key)) extras.add(key);
    } else {
      extras.delete(key);
      if (fromRoles.has(key)) revoked.add(key);
    }
  };

  if (!checked && permission === 'view') {
    availablePermissions.forEach((key) => set(key, false));
  } else {
    set(permission, checked);
    if (checked && permission !== 'view') set('view', true);
  }
  return {
    ...decisions,
    extras: { ...decisions.extras, [code]: extras },
    revoked: { ...decisions.revoked, [code]: revoked },
  };
};

/** The form's starting decisions from a saved user (null = a new user). */
export const initialDecisions = (user) => {
  const extras = {};
  const revoked = {};
  const extraExpiry = {};
  (user?.extraModules || [])
    .filter((entry) => entry.isAvailable && !entry.isExpired)
    .forEach((entry) => {
      extras[entry.moduleCode] = new Set(entry.permissions);
      extraExpiry[entry.moduleCode] = entry.expiryDay || '';
    });
  (user?.revokedPermissions || []).forEach((entry) => {
    revoked[entry.moduleCode] = new Set(entry.permissions);
  });
  return { extras, revoked, extraExpiry };
};

/** The form's starting role selection: roleId -> { expiryDay }. */
export const initialRoles = (user) => new Map((user?.roles || []).map((role) => [role.roleId, { expiryDay: role.expiryDay || '' }]));

/**
 * The access part of the create / update request.
 * @param {Array} modules - the form options' modules (only these can be sent)
 */
export const buildAccessPayload = (selectedRoles, decisions, granted, modules) => ({
  roles: [...selectedRoles.entries()].map(([roleId, { expiryDay }]) => ({ roleId, expiryDate: expiryDay || null })),
  extraModules: modules
    .map(({ moduleCode }) => ({ moduleCode, permissions: sortPermissions(extrasOf(moduleCode, granted, decisions)) }))
    .filter((entry) => entry.permissions.length > 0)
    .map((entry) => ({ ...entry, expiryDate: decisions.extraExpiry[entry.moduleCode] || null })),
  revokedPermissions: modules
    .map(({ moduleCode }) => ({ moduleCode, permissions: sortPermissions(revokedOf(moduleCode, granted, decisions)) }))
    .filter((entry) => entry.permissions.length > 0),
});
