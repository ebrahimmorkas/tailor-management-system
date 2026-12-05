import { useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import Badge from '../../../../components/common/Badge/Badge';
import Spinner from '../../../../components/common/Spinner/Spinner';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import PermissionMatrix from '../../../../components/common/PermissionMatrix';
import RoleAssignmentList from './RoleAssignmentList';
import { PERMISSIONS, PERMISSION_LABELS } from '../../../modules/permissions';
import {
  buildAccessPayload,
  dateToDay,
  dayToDate,
  effectiveOf,
  extrasOf,
  formatDay,
  grantedByRoles,
  initialDecisions,
  initialRoles,
  revokedOf,
  togglePermission,
} from '../accessModel';
import {
  EMAIL_PATTERN,
  NAME_PATTERN,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_PATTERN,
  PHONE_PATTERN,
  USER_EMAIL_MAX_LENGTH,
  USER_NAME_MAX_LENGTH,
  USER_NAME_MIN_LENGTH,
} from '../constants';

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const validateDetails = ({ name, email, phone, password }, { isEdit, passwordEditable }) => {
  const found = {};
  if (!name) found.name = 'Name is required.';
  else if (name.length < USER_NAME_MIN_LENGTH) found.name = `Name must be at least ${USER_NAME_MIN_LENGTH} characters long.`;
  else if (name.length > USER_NAME_MAX_LENGTH) found.name = `Name must be at most ${USER_NAME_MAX_LENGTH} characters long.`;
  else if (!NAME_PATTERN.test(name)) found.name = 'Name may contain only English letters, spaces and dots (e.g. M. Hussain).';

  if (!email) found.email = 'Email is required.';
  else if (email.length > USER_EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) found.email = 'Enter a valid email address.';

  if (!phone) found.phone_no = 'Phone number is required.';
  else if (!PHONE_PATTERN.test(phone)) found.phone_no = 'Phone number must be 10 to 14 digits, with an optional leading +.';

  const passwordRequired = !isEdit;
  if (passwordEditable && (password || passwordRequired)) {
    if (!password) found.password = 'Password is required.';
    else if (password.length < PASSWORD_MIN_LENGTH) found.password = `Password must be at least ${PASSWORD_MIN_LENGTH} characters long.`;
    else if (password.length > PASSWORD_MAX_LENGTH) found.password = `Password must be at most ${PASSWORD_MAX_LENGTH} characters long.`;
    else if (password !== password.trim()) found.password = 'Password cannot start or end with a space.';
    else if (!PASSWORD_PATTERN.test(password)) found.password = 'Password must contain an uppercase letter, a lowercase letter and a number.';
  }
  return found;
};

const SectionTitle = ({ title, description }) => (
  <div className="mb-3">
    <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
    {description && <p className="text-xs text-gray-500">{description}</p>}
  </div>
);

const LegendSwatch = ({ className, label }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className={`h-3 w-3 rounded-sm ring-1 ring-inset ring-black/5 ${className}`} aria-hidden="true" />
    {label}
  </span>
);

/**
 * Create / edit / view a staff user: details, password, roles (each with an
 * optional last day) and - for every module the vendor has - the
 * permissions, which can be changed for this user only:
 *   ticking something no role gives  = an extra permission (with its own
 *                                      optional last day per module);
 *   unticking something a role gives = removed for this user.
 * Modules in no role are listed too, so access can be given without a role.
 * A staff user editing others can only give what they hold themselves.
 *
 * @param {Object|null} props.user - the one being edited / viewed, or null to create
 * @param {Object|null} props.options - getUserFormOptions() result, null while loading
 * @param {string} props.optionsError - the options could not be loaded
 * @param {boolean} [props.readOnly]
 * @param {(values) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {Function} props.onClose
 */
const UserFormModal = ({ user, options, optionsError, readOnly = false, onSubmit, onClose }) => {
  const isEdit = !!user;
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone_no || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState(() => initialRoles(user));
  const [decisions, setDecisions] = useState(() => initialDecisions(user));
  const [designationIds, setDesignationIds] = useState(() => (user?.designations || []).map((d) => d.designationId));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const originalRoleIds = useMemo(() => new Set((user?.roles || []).map((role) => role.roleId)), [user]);
  // What the user could already do - always allowed to stay ticked.
  const originalAccess = useMemo(
    () => new Map((user?.access || []).map((entry) => [entry.moduleCode, new Set(entry.permissions)])),
    [user]
  );
  const rolesById = useMemo(() => new Map((options?.roles || []).map((role) => [role.roleId, role])), [options]);
  // Today in the vendor's timezone, from the server (decides which dates are past).
  const today = options?.today || '';
  const granted = useMemo(() => grantedByRoles(selectedRoles, rolesById, today), [selectedRoles, rolesById, today]);
  const modules = useMemo(() => options?.modules || [], [options]);

  // Designations (labels only - they give no access). Shown only while
  // Designation Master is available. An inactive designation can't be newly
  // given, but one the user already has stays listed so it can be kept or removed.
  const designationsEnabled = !!options?.designationsEnabled;
  const heldDesignationIds = useMemo(() => new Set((user?.designations || []).map((d) => d.designationId)), [user]);
  const designationOptions = useMemo(
    () => (options?.designations || [])
      .filter((d) => d.status === 'A' || heldDesignationIds.has(d.designationId))
      .map((d) => ({ value: d.designationId, label: d.status === 'A' ? d.name : `${d.name} (inactive)`, code: d.code })),
    [options, heldDesignationIds]
  );

  // A staff editor (grantable set) may only give what they hold.
  const grantable = options?.grantable ?? null;
  const canGivePermission = (code, permission) => grantable === null || !!grantable[code]?.includes(permission);
  const canGiveRole = (roleId) => {
    const role = rolesById.get(roleId);
    return !!role && role.modules.every(({ moduleCode, permissions }) => permissions.every((p) => canGivePermission(moduleCode, p)));
  };

  const passwordEditable = !readOnly && (!isEdit || !!options?.canChangePassword);

  // Extra modules after this edit, against the plan limits.
  const extraModuleCodes = modules.map((m) => m.moduleCode).filter((code) => extrasOf(code, granted, decisions).length > 0);
  const perUserLimit = options?.usage?.extraModules?.perUserLimit ?? null;
  const usersWithExtras = options?.usage?.extraModules;
  const hadExtras = (user?.extraModules || []).some((entry) => !entry.isExpired);
  const overPerUserLimit = perUserLimit !== null && extraModuleCodes.length > perUserLimit;
  const noExtraSlotLeft = extraModuleCodes.length > 0 && !hadExtras
    && usersWithExtras && usersWithExtras.limit !== null && usersWithExtras.remaining === 0;
  const expiredExtras = (user?.extraModules || []).filter((entry) => entry.isExpired && entry.isAvailable);
  const unavailableExtras = (user?.extraModules || []).filter((entry) => !entry.isAvailable);

  const clearError = (field) => {
    if (errors[field] || errors.form) setErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  const toggleRole = (roleId, checked) => {
    setSelectedRoles((prev) => {
      const next = new Map(prev);
      if (checked) next.set(roleId, { expiryDay: '' });
      else next.delete(roleId);
      return next;
    });
    clearError('roles');
  };

  const setRoleExpiry = (roleId, expiryDay) => {
    setSelectedRoles((prev) => new Map(prev).set(roleId, { expiryDay }));
  };

  const toggleCell = (row, permission, checked) => {
    setDecisions((prev) => togglePermission(prev, row.key, permission, checked, granted, row.availablePermissions));
    clearError('access');
  };

  const toggleRow = (row, checked) => {
    setDecisions((prev) => {
      if (!checked) return togglePermission(prev, row.key, 'view', false, granted, row.availablePermissions);
      return row.availablePermissions
        .filter((permission) => canGivePermission(row.key, permission) || originalAccess.get(row.key)?.has(permission))
        .reduce((acc, permission) => togglePermission(acc, row.key, permission, true, granted, row.availablePermissions), prev);
    });
    clearError('access');
  };

  const setExtraExpiry = (code, day) => {
    setDecisions((prev) => ({ ...prev, extraExpiry: { ...prev.extraExpiry, [code]: day } }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (readOnly) return;
    const details = { name: cleanText(name), email: email.trim().toLowerCase(), phone: phone.trim(), password };
    const found = validateDetails(details, { isEdit, passwordEditable });
    if (overPerUserLimit) found.access = `A user can have at most ${perUserLimit} extra module(s) at a time - use a role instead.`;
    else if (noExtraSlotLeft) found.access = `Only ${usersWithExtras.limit} user(s) can have extra modules at a time - use a role instead.`;
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    const result = await onSubmit({
      name: details.name,
      email: details.email,
      phone_no: details.phone,
      ...(passwordEditable && password ? { password } : {}),
      ...buildAccessPayload(selectedRoles, decisions, granted, modules),
      // Only while available - missing = the server keeps them as they are.
      ...(designationsEnabled ? { designationIds } : {}),
    });
    setSaving(false);
    if (!result.success) {
      const fieldErrors = result.fieldErrors || {};
      const accessError = Object.entries(fieldErrors).find(([field]) => /^(roles|extraModules|revokedPermissions)/.test(field))?.[1];
      const designationError = Object.entries(fieldErrors).find(([field]) => field.startsWith('designationIds'))?.[1]
        || (!Object.keys(fieldErrors).length && /designation/i.test(result.message || '') ? result.message : '');
      const known = fieldErrors.name || fieldErrors.email || fieldErrors.phone_no || fieldErrors.password || accessError || designationError;
      setErrors({
        name: fieldErrors.name || '',
        email: fieldErrors.email || '',
        phone_no: fieldErrors.phone_no || '',
        password: fieldErrors.password || '',
        access: accessError || '',
        designations: designationError || '',
        form: known ? '' : (result.message || 'Could not save the user.'),
      });
    }
  };

  const title = readOnly ? 'User details' : isEdit ? 'Edit user' : 'Add user';

  const matrixRows = modules.map((module) => ({
    key: module.moduleCode,
    label: module.moduleName,
    availablePermissions: module.availablePermissions,
  }));

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={title}
      size="xl"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>{readOnly ? 'Close' : 'Cancel'}</Button>
          {!readOnly && (
            <Button type="submit" form="user-form" loading={saving} loadingText="Saving…" disabled={!options}>
              {isEdit ? 'Save' : 'Add user'}
            </Button>
          )}
        </div>
      )}
    >
      <form id="user-form" onSubmit={handleSubmit} noValidate className="space-y-6">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{errors.form}</p>}

        {/* Details */}
        <section>
          <SectionTitle title="Details" description="The user signs in with this email or phone number." />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField
              label="Full name"
              name="name"
              id="user-name"
              placeholder="e.g. M. Hussain"
              value={name}
              maxLength={USER_NAME_MAX_LENGTH}
              required
              autoFocus={!readOnly}
              autoComplete="off"
              disabled={readOnly}
              error={errors.name}
              onChange={(e) => { setName(e.target.value); clearError('name'); }}
            />
            <InputField
              label="Phone number"
              type="tel"
              name="phone_no"
              id="user-phone"
              placeholder="e.g. 9876543210"
              inputMode="tel"
              value={phone}
              maxLength={15}
              required
              autoComplete="off"
              disabled={readOnly}
              error={errors.phone_no}
              onChange={(e) => { setPhone(e.target.value.replace(/[^\d+]/g, '')); clearError('phone_no'); }}
            />
            <InputField
              label="Email"
              type="email"
              name="email"
              id="user-email"
              placeholder="name@example.com"
              value={email}
              maxLength={USER_EMAIL_MAX_LENGTH}
              required
              autoComplete="off"
              disabled={readOnly}
              error={errors.email}
              onChange={(e) => { setEmail(e.target.value); clearError('email'); }}
            />
            {passwordEditable ? (
              <div>
                <InputField
                  label={isEdit ? 'New password (optional)' : 'Password'}
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  id="user-password"
                  placeholder={isEdit ? 'Leave empty to keep the current one' : 'At least 8 characters'}
                  value={password}
                  maxLength={PASSWORD_MAX_LENGTH}
                  required={!isEdit}
                  autoComplete="new-password"
                  error={errors.password}
                  onChange={(e) => { setPassword(e.target.value); clearError('password'); }}
                />
                <button
                  type="button"
                  className="mt-1 text-xs font-medium text-blue-600 hover:text-blue-800"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? 'Hide password' : 'Show password'}
                </button>
                <p className="mt-1 text-xs text-gray-500">
                  Upper and lower case letters and a number.{isEdit ? ' Setting a new one signs the user out everywhere.' : ''}
                </p>
              </div>
            ) : isEdit && !readOnly ? (
              <p className="self-end rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">
                Changing passwords is not enabled for your account.
              </p>
            ) : null}
          </div>
        </section>

        {optionsError ? (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Could not load roles and modules: {optionsError}</p>
        ) : !options ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : (
          <>
            {/* Designations */}
            {designationsEnabled && (
              <section>
                {designationOptions.length === 0 ? (
                  <>
                    <SectionTitle title="Designations" />
                    <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
                      No designations yet. Add them in Designation Master.
                    </p>
                  </>
                ) : (
                  <Dropdown
                    id="user-designations"
                    name="designationIds"
                    label="Designations"
                    placeholder="Select designations"
                    options={designationOptions}
                    value={designationIds}
                    multiple
                    searchable={designationOptions.length > 6}
                    clearable={!readOnly}
                    disabled={readOnly}
                    error={errors.designations}
                    helperText="Optional. The user's job titles - pick one or more. They don't change what the user can access."
                    renderOption={(option, isSelected) => (
                      <span className="flex w-full items-center justify-between gap-3">
                        <span className="min-w-0 break-words">{option.label}</span>
                        <span className="flex shrink-0 items-center gap-2">
                          <span className="font-mono text-xs text-gray-400">{option.code}</span>
                          {isSelected && (
                            <svg className="h-4 w-4 text-blue-600" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
                              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                            </svg>
                          )}
                        </span>
                      </span>
                    )}
                    onChange={(value) => {
                      setDesignationIds(Array.isArray(value) ? value : []);
                      clearError('designations');
                    }}
                  />
                )}
              </section>
            )}

            {/* Roles */}
            <section>
              <SectionTitle
                title="Roles"
                description="Optional. A user can have several roles - they get everything those roles allow."
              />
              <RoleAssignmentList
                roles={options.roles}
                selected={selectedRoles}
                originalRoleIds={originalRoleIds}
                today={today}
                canGive={canGiveRole}
                readOnly={readOnly}
                onToggle={toggleRole}
                onExpiryChange={setRoleExpiry}
              />
            </section>

            {/* Permissions */}
            <section>
              <SectionTitle
                title="Modules and permissions"
                description="Every module is listed. Tick to give a permission to this user only, untick to take away one a role gives."
              />
              <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-600">
                <LegendSwatch className="bg-sky-100" label="From a role" />
                <LegendSwatch className="bg-emerald-100" label="Extra for this user" />
                <LegendSwatch className="bg-red-100" label="Removed for this user" />
                {perUserLimit !== null && (
                  <span className={`sm:ml-auto ${overPerUserLimit ? 'font-medium text-red-600' : ''}`}>
                    Extra modules: {extraModuleCodes.length} of {perUserLimit}
                  </span>
                )}
              </div>
              {errors.access && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{errors.access}</p>}
              {noExtraSlotLeft && !errors.access && (
                <p className="mb-3 rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
                  {usersWithExtras.limit} user(s) already have extra modules - the most your plan allows. Use a role instead.
                </p>
              )}

              <PermissionMatrix
                caption="Modules and permissions"
                permissions={PERMISSIONS}
                rows={matrixRows}
                readOnly={readOnly}
                emptyText="No modules are available for your account."
                getCellState={(row, permission) => {
                  const effective = effectiveOf(row.key, granted, decisions);
                  const fromRole = granted.get(row.key)?.has(permission);
                  const checked = effective.has(permission);
                  const hasOtherThanView = [...effective].some((key) => key !== 'view');
                  const mayGive = canGivePermission(row.key, permission) || !!originalAccess.get(row.key)?.has(permission);
                  const tone = checked ? (fromRole ? 'inherited' : 'added') : fromRole ? 'removed' : null;
                  return {
                    checked,
                    tone,
                    disabled: (permission === 'view' && hasOtherThanView) || (!checked && !mayGive),
                    title: !checked && !mayGive
                      ? 'You can only give permissions you have yourself.'
                      : tone === 'inherited' ? 'Given by a role' : tone === 'added' ? 'Extra for this user' : tone === 'removed' ? 'Removed for this user' : undefined,
                  };
                }}
                onToggle={toggleCell}
                onToggleRow={toggleRow}
                renderRowBadge={(row) => {
                  const extras = extrasOf(row.key, granted, decisions);
                  const removed = revokedOf(row.key, granted, decisions);
                  return (
                    <>
                      {granted.has(row.key) && <Badge size="sm" variant="blue">Role</Badge>}
                      {extras.length > 0 && <Badge size="sm" variant="green">Extra</Badge>}
                      {removed.length > 0 && <Badge size="sm" variant="red">{removed.length} removed</Badge>}
                    </>
                  );
                }}
                renderRowDetails={(row) => {
                  const extras = extrasOf(row.key, granted, decisions);
                  if (extras.length === 0) return null;
                  const day = decisions.extraExpiry[row.key] || '';
                  return (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-4">
                      <p className="text-xs text-gray-600 sm:pb-2">
                        Extra: <span className="font-medium">{extras.map((key) => PERMISSION_LABELS[key] || key).join(', ')}</span>
                      </p>
                      <div className="sm:w-64">
                        <DatePicker
                          label="Extra access until (optional)"
                          value={day || undefined}
                          minDate={dayToDate(today)}
                          disabled={readOnly}
                          helperText={day ? `Until the end of ${formatDay(day)}.` : 'No end date.'}
                          onChange={(date) => setExtraExpiry(row.key, dateToDay(date))}
                        />
                      </div>
                    </div>
                  );
                }}
              />

              {(expiredExtras.length > 0 || unavailableExtras.length > 0) && (
                <div className="mt-3 space-y-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
                  {expiredExtras.length > 0 && (
                    <p>
                      Expired extra access ({expiredExtras.map((m) => `${m.moduleName} - ${formatDay(m.expiryDay)}`).join(', ')})
                      {readOnly ? '.' : ' is removed when you save. Tick it again to give it back.'}
                    </p>
                  )}
                  {unavailableExtras.length > 0 && (
                    <p>
                      No longer available for your account - kept, but they give no access:{' '}
                      {unavailableExtras.map((m) => m.moduleName).join(', ')}.
                    </p>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </form>
    </Modal>
  );
};

export default UserFormModal;
