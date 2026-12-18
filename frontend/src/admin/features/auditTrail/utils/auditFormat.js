// How audit entries read on screen (pure helpers).
import { formatZonedDateTime } from '../../../../utils/zonedDate';

export const ACTION_META = Object.freeze({
  CREATE: { label: 'Created', variant: 'green' },
  UPDATE: { label: 'Changed', variant: 'blue' },
  DELETE: { label: 'Deleted', variant: 'red' },
  ACTIVATE: { label: 'Activated', variant: 'green' },
  DEACTIVATE: { label: 'Deactivated', variant: 'gray' },
  LOGIN: { label: 'Logged in', variant: 'purple' },
  LOGOUT: { label: 'Logged out', variant: 'gray' },
});

export const ACTION_OPTIONS = Object.entries(ACTION_META).map(([value, meta]) => ({ value, label: meta.label }));

const STATUS_LABELS = { A: 'Active', I: 'Inactive', D: 'Deleted' };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/;

/** "payment.advanceAmount" -> "Payment › Advance amount". */
export const fieldLabel = (field) => field
  .split('.')
  .map((part) => {
    const words = part.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/_/g, ' ').toLowerCase();
    return words.charAt(0).toUpperCase() + words.slice(1);
  })
  .join(' › ');

/** A stored value as text ('—' for none). */
export const valueText = (field, value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (field === 'status' && STATUS_LABELS[value]) return STATUS_LABELS[value];
  if (typeof value === 'string' && ISO_DATE.test(value)) return formatZonedDateTime(value);
  return String(value);
};
