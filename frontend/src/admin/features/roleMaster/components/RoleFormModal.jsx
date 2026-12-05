import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import Switch from '../../../../components/common/Switch/Switch';
import Badge from '../../../../components/common/Badge/Badge';
import Spinner from '../../../../components/common/Spinner/Spinner';
import PermissionMatrix from '../../../../components/common/PermissionMatrix';
import RoleUsersNotice from './RoleUsersNotice';
import * as roleMasterApi from '../api/roleMasterApi';
import {
  PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_NAME_MIN_LENGTH,
  ROLE_NAME_MAX_LENGTH,
  ROLE_DESCRIPTION_MAX_LENGTH,
} from '../constants';
import { useErrorToast } from '../../../../components/common/Toast';

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

// { moduleCode: Set(permissions) } from a role's (available) modules.
const toSelection = (role) => Object.fromEntries(
  (role?.modules || []).filter((m) => m.isAvailable).map((m) => [m.moduleCode, new Set(m.permissions)])
);

/**
 * Create / edit / view a role: name, description, status (edit), and per
 * module the operations allowed. Ticking any operation ticks View too (it
 * cannot be unticked while another one is on). Modules the role has but that
 * are no longer available to the vendor are listed read-only - the backend
 * keeps them as they are.
 *
 * Deactivating a role that users have asks for confirmation first, naming
 * who loses access.
 *
 * @param {Object|null} props.role - the one being edited / viewed, or null to create
 * @param {Array|null} props.assignableModules - [{ moduleCode, moduleName, availablePermissions }], null while loading
 * @param {string} props.modulesError - the assignable modules could not be loaded
 * @param {boolean} props.readOnly - view only (vendor's Role Master is read-only)
 * @param {(moduleCode, permission) => boolean} [props.canGrant] - whether the signed-in user may give
 *   this permission (a staff user only gives what they hold); omitted = everything
 * @param {(values) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {Function} props.onClose
 */
const RoleFormModal = ({ role, assignableModules, modulesError, readOnly = false, canGrant, onSubmit, onClose }) => {
  const isEdit = !!role;
  const [roleName, setRoleName] = useState(role?.roleName || '');
  const [description, setDescription] = useState(role?.description || '');
  const [isActive, setIsActive] = useState(role ? role.status === 'A' : true);
  const [selection, setSelection] = useState(() => toSelection(role));
  const [errors, setErrors] = useState({});
  const toastErrors = useErrorToast();
  const [saving, setSaving] = useState(false);
  // Deactivation warning: null = not asked yet.
  const [confirmInfo, setConfirmInfo] = useState(null);

  const unavailableModules = (role?.modules || []).filter((m) => !m.isAvailable);
  // What the role already gave can always be kept or removed; only adding
  // is limited to what the signed-in user may give.
  const original = toSelection(role);
  const isGrantable = (moduleCode, permission) => !canGrant || canGrant(moduleCode, permission) || !!original[moduleCode]?.has(permission);

  const togglePermission = (moduleCode, permission, checked) => {
    setSelection((prev) => {
      const next = new Set(prev[moduleCode] || []);
      if (checked) {
        next.add(permission);
        next.add('view');
      } else {
        next.delete(permission);
      }
      return { ...prev, [moduleCode]: next };
    });
    if (errors.modules) setErrors((prev) => ({ ...prev, modules: '' }));
  };

  // Whole row on / off - only the permissions the user may change move.
  const toggleWholeModule = (module, checked) => {
    setSelection((prev) => {
      const next = new Set(prev[module.moduleCode] || []);
      module.availablePermissions
        .filter((permission) => isGrantable(module.moduleCode, permission))
        .forEach((permission) => (checked ? next.add(permission) : next.delete(permission)));
      if (checked && next.size > 0) next.add('view');
      return { ...prev, [module.moduleCode]: next };
    });
  };

  const validate = () => {
    const found = {};
    const name = cleanText(roleName);
    if (!name) found.roleName = 'Role name is required.';
    else if (name.length < ROLE_NAME_MIN_LENGTH) found.roleName = `Role name must be at least ${ROLE_NAME_MIN_LENGTH} characters long.`;
    else if (name.length > ROLE_NAME_MAX_LENGTH) found.roleName = `Role name must be at most ${ROLE_NAME_MAX_LENGTH} characters long.`;
    if (cleanText(description).length > ROLE_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${ROLE_DESCRIPTION_MAX_LENGTH} characters long.`;
    }
    return found;
  };

  const buildValues = () => ({
    roleName: cleanText(roleName),
    description: cleanText(description),
    modules: (assignableModules || [])
      .filter((m) => (selection[m.moduleCode]?.size || 0) > 0)
      .map((m) => ({
        moduleCode: m.moduleCode,
        permissions: PERMISSIONS.map((p) => p.key).filter((key) => selection[m.moduleCode].has(key)),
      })),
    ...(isEdit ? { status: isActive ? 'A' : 'I' } : {}),
  });

  const save = async () => {
    setSaving(true);
    const result = await onSubmit(buildValues());
    setSaving(false);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      setConfirmInfo(null);
      const fieldErrors = result.fieldErrors || {};
      const moduleError = Object.entries(fieldErrors).find(([field]) => field.startsWith('modules'))?.[1];
      setErrors({
        roleName: fieldErrors.roleName || '',
        description: fieldErrors.description || '',
        modules: moduleError || '',
        form: fieldErrors.roleName || fieldErrors.description || moduleError ? '' : (result.message || 'Could not save the role.'),
      });
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (readOnly) return;
    const found = validate();
    setErrors(found);
    toastErrors(found);
    if (Object.keys(found).length > 0) return;

    // Active -> inactive: show who loses access before saving.
    if (isEdit && role.status === 'A' && !isActive && !confirmInfo) {
      setConfirmInfo({ loading: true });
      try {
        const info = await roleMasterApi.getRoleUsers(role._id);
        if (info.userCount === 0) {
          setConfirmInfo(null);
          await save();
          return;
        }
        setConfirmInfo({ info });
      } catch (err) {
        setConfirmInfo({ error: err.message || 'unknown error' });
      }
      return;
    }
    await save();
  };

  const title = readOnly ? 'Role details' : isEdit ? 'Edit role' : 'Add role';
  const confirming = !!confirmInfo && !confirmInfo.loading;

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={title}
      size="xl"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={confirming ? () => setConfirmInfo(null) : onClose} disabled={saving}>
            {readOnly ? 'Close' : confirming ? 'Back' : 'Cancel'}
          </Button>
          {!readOnly && (
            <Button
              type="submit"
              form="role-form"
              variant={confirming ? 'danger' : 'primary'}
              loading={saving || !!confirmInfo?.loading}
              loadingText="Saving…"
              // Without the module list, saving would drop the role's modules.
              disabled={!assignableModules}
            >
              {confirming ? 'Deactivate anyway' : isEdit ? 'Save' : 'Add'}
            </Button>
          )}
        </div>
      )}
    >
      <form id="role-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}

        {confirming ? (
          <div className="space-y-3">
            <p className="text-sm text-gray-700">
              You are marking <span className="font-semibold">“{cleanText(roleName)}”</span> inactive.
            </p>
            <RoleUsersNotice info={confirmInfo.info} error={confirmInfo.error} />
          </div>
        ) : (
          <>
            <InputField
              label="Role name"
              name="roleName"
              id="role-name"
              placeholder="e.g. Measurement Master Role"
              value={roleName}
              maxLength={ROLE_NAME_MAX_LENGTH}
              required
              autoFocus={!readOnly}
              autoComplete="off"
              disabled={readOnly}
              error={errors.roleName}
              onChange={(e) => {
                setRoleName(e.target.value);
                if (errors.roleName) setErrors((prev) => ({ ...prev, roleName: '' }));
              }}
            />

            <div>
              <TextArea
                label="Description (optional)"
                name="description"
                id="role-description"
                value={description}
                maxLength={ROLE_DESCRIPTION_MAX_LENGTH}
                rows={2}
                showCharCount
                disabled={readOnly}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (errors.description) setErrors((prev) => ({ ...prev, description: '' }));
                }}
              />
              {errors.description && <p className="mt-1 text-sm text-red-600">{errors.description}</p>}
            </div>

            {isEdit && (
              <Switch
                label="Active"
                description={isActive ? 'Users with this role can use its modules.' : 'Users with this role lose access to its modules.'}
                checked={isActive}
                disabled={readOnly}
                onChange={(e) => setIsActive(e.target.checked)}
              />
            )}

            <div>
              <p className="mb-1 text-sm font-medium text-gray-700">Modules and permissions</p>
              <p className="mb-2 text-xs text-gray-500">
                Optional - you can add modules later. Ticking any permission also gives View.
              </p>
              {errors.modules && <p className="mb-2 text-sm text-red-600">{errors.modules}</p>}

              {modulesError ? (
                <p className="text-sm text-red-600">Could not load modules: {modulesError}</p>
              ) : !assignableModules ? (
                <div className="flex justify-center py-6"><Spinner /></div>
              ) : assignableModules.length === 0 ? (
                <p className="text-sm text-gray-500">No modules are available to add to a role.</p>
              ) : (
                <PermissionMatrix
                  caption="Modules and permissions"
                  permissions={PERMISSIONS}
                  rows={assignableModules.map((module) => ({
                    key: module.moduleCode,
                    label: module.moduleName,
                    availablePermissions: module.availablePermissions,
                  }))}
                  readOnly={readOnly}
                  getCellState={(row, permission) => {
                    const chosen = selection[row.key] || new Set();
                    const hasOtherThanView = [...chosen].some((key) => key !== 'view');
                    const allowed = isGrantable(row.key, permission);
                    return {
                      checked: chosen.has(permission),
                      // View stays while another permission is on; what the
                      // user may not give stays as it was.
                      disabled: (permission === 'view' && hasOtherThanView) || !allowed,
                      title: allowed ? undefined : 'You can only give permissions you have yourself.',
                    };
                  }}
                  onToggle={(row, permission, checked) => togglePermission(row.key, permission, checked)}
                  onToggleRow={(row, checked) => toggleWholeModule(assignableModules.find((m) => m.moduleCode === row.key), checked)}
                />
              )}

              {unavailableModules.length > 0 && (
                <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2">
                  <p className="text-xs text-gray-500 mb-1">
                    No longer available for your account - kept in the role, but they give no access:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {unavailableModules.map((m) => (
                      <Badge key={m.moduleCode} variant="gray" outline>
                        {m.moduleName}: {m.permissions.map((key) => PERMISSION_LABELS[key] || key).join(', ')}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </form>
    </Modal>
  );
};

export default RoleFormModal;
