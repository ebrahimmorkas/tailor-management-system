// Same values as backend/src/models/WorkMaster.js WORK_LOCATIONS.
export const WORK_LOCATIONS = Object.freeze({ IN_HOUSE: 'IN_HOUSE', OUT_HOUSE: 'OUT_HOUSE' });
export const DEFAULT_WORK_LOCATION = WORK_LOCATIONS.IN_HOUSE;

export const WORK_LOCATION_OPTIONS = [
  { value: WORK_LOCATIONS.IN_HOUSE, label: 'In House' },
  { value: WORK_LOCATIONS.OUT_HOUSE, label: 'Out House' },
];

// Badge colour per location (components/common/Badge variants).
export const WORK_LOCATION_BADGE = {
  [WORK_LOCATIONS.IN_HOUSE]: 'blue',
  [WORK_LOCATIONS.OUT_HOUSE]: 'purple',
};

export const workLocationLabel = (value) =>
  WORK_LOCATION_OPTIONS.find((option) => option.value === value)?.label || 'In House';
