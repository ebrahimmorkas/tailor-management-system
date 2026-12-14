import { WORK_LOCATIONS } from '../../workMaster/constants/workLocation';

// Same values as backend/src/models/WorkAssignment.js.
export const WORK_STATUSES = Object.freeze({
  ASSIGNED: 'ASSIGNED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
});
export const OPEN_STATUSES = [WORK_STATUSES.ASSIGNED, WORK_STATUSES.IN_PROGRESS];
export const isOpen = (assignment) => OPEN_STATUSES.includes(assignment.workStatus);
export const isOutHouse = (assignment) => assignment.workLocation === WORK_LOCATIONS.OUT_HOUSE;

// Labels follow In / Out House: in house work is "handed over" and "done";
// out house work is "given out" and "returned".
export const statusLabel = (assignment) => {
  const out = isOutHouse(assignment);
  switch (assignment.workStatus) {
    case WORK_STATUSES.ASSIGNED: return 'Not handed over';
    case WORK_STATUSES.IN_PROGRESS: return out ? 'Given out' : 'In progress';
    case WORK_STATUSES.COMPLETED: return out ? 'Returned' : 'Done';
    case WORK_STATUSES.CANCELLED: return 'Cancelled';
    default: return assignment.workStatus;
  }
};

export const STATUS_BADGE = {
  ASSIGNED: 'gray',
  IN_PROGRESS: 'blue',
  COMPLETED: 'green',
  CANCELLED: 'red',
};

export const STATUS_FILTER_OPTIONS = [
  { value: 'open', label: 'Open (not finished)' },
  { value: 'ASSIGNED', label: 'Not handed over' },
  { value: 'IN_PROGRESS', label: 'In progress / given out' },
  { value: 'COMPLETED', label: 'Done / returned' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'all', label: 'All' },
];

export const PRIORITIES = [
  { value: 'LOW', label: 'Low' },
  { value: 'NORMAL', label: 'Normal' },
  { value: 'HIGH', label: 'High' },
  { value: 'URGENT', label: 'Urgent' },
];
export const DEFAULT_PRIORITY = 'NORMAL';
export const PRIORITY_BADGE = { LOW: 'gray', NORMAL: 'blue', HIGH: 'yellow', URGENT: 'red' };
export const priorityLabel = (value) => PRIORITIES.find((p) => p.value === value)?.label || value;

// Where an order is (backend Order.workStage).
export const ORDER_STAGES = [
  { value: 'PENDING', label: 'Work not given', badge: 'gray' },
  { value: 'IN_WORK', label: 'In work', badge: 'blue' },
  { value: 'READY', label: 'Ready', badge: 'green' },
  { value: 'DELIVERED', label: 'Delivered', badge: 'purple' },
];
export const stageOf = (value) => ORDER_STAGES.find((s) => s.value === value) || ORDER_STAGES[0];

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'dueSoon', label: 'Due soonest' },
  { value: 'priority', label: 'Most important' },
];

// "Kurta › Pathani › M2"
export const setLabel = ({ clothTypeName, subTypeName, setNumber }, short = false) => [
  clothTypeName,
  subTypeName,
  short ? `M${setNumber}` : `Measurement ${setNumber}`,
].filter(Boolean).join(' › ');

const DAY_FORMAT = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** "14 Dec 2026" for a 'YYYY-MM-DD' day (no timezone shift). */
export const formatDay = (day) => {
  if (!day) return '—';
  const [y, m, d] = day.split('-').map(Number);
  if (!y || !m || !d) return '—';
  return DAY_FORMAT.format(new Date(Date.UTC(y, m - 1, d)));
};

/** Whole days from `from` to `to` ('YYYY-MM-DD'). */
export const daysBetween = (from, to) => {
  if (!from || !to) return null;
  const toUtc = (day) => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((toUtc(to) - toUtc(from)) / 86400000);
};

/** A Date from the DatePicker -> 'YYYY-MM-DD' (its local calendar day). */
export const dayOf = (date) => {
  if (!date) return null;
  if (typeof date === 'string') return date;
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** 'YYYY-MM-DD' -> a local Date for the DatePicker's min / max. */
export const dateOf = (day) => {
  if (!day) return undefined;
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const piecesText = (n) => `${n} pc${n === 1 ? '' : 's'}`;

/** A measurement's key across the screens: cloth | sub type | set key. */
export const lineKeyOf = (set) => `${set.clothTypeId}|${set.subTypeId || ''}|${set.setKey}`;
