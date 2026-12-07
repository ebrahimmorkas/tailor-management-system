// Every operation a module can allow, in display order (backend
// ModuleMaster MODULE_PERMISSIONS). 'view' is implied by any other one.
// Shared by every screen that shows or edits permissions (Role Master, Users).
export const PERMISSIONS = [
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'changeStatus', label: 'Change status' },
  { key: 'reorder', label: 'Reorder' },
  { key: 'increaseStock', label: 'Increase stock' },
  { key: 'decreaseStock', label: 'Decrease stock' },
  { key: 'adjustStock', label: 'Adjust stock' },
];

export const PERMISSION_KEYS = PERMISSIONS.map((p) => p.key);

export const PERMISSION_LABELS = Object.fromEntries(PERMISSIONS.map((p) => [p.key, p.label]));

/** Permission keys in display order. */
export const sortPermissions = (keys) => PERMISSION_KEYS.filter((key) => keys.includes(key));
