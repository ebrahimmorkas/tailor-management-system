// Same values as backend/src/models/EmbroideryMaster.js.
export const EMBROIDERY_TYPE_OPTIONS = Object.freeze([
  Object.freeze({ value: 'HAND', label: 'Hand' }),
  Object.freeze({ value: 'MACHINE', label: 'Machine' }),
]);

export const EMBROIDERY_TYPE_BADGE = Object.freeze({ HAND: 'purple', MACHINE: 'blue' });

/** "Hand" / "Machine"; '' when the embroidery has no type yet. */
export const embroideryTypeLabel = (value) => EMBROIDERY_TYPE_OPTIONS.find((type) => type.value === value)?.label || '';

/** "Zari border (Hand)"; just the name when there is no type (makkhi too). */
export const nameWithType = (name, embroideryType) => {
  const label = embroideryTypeLabel(embroideryType);
  return label ? `${name} (${label})` : name;
};
