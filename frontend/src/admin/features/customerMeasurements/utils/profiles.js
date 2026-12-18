// Pure helpers for a customer's saved measurements (profiles) - shared by
// the Customer Measurements screens and the order form.
//
// Profile: { _id, clothTypeId, clothTypeName, subTypeIds: string[], name,
//   measurements: [{ measurementId, name, code, value }], description,
//   lastOrderNumber, updatedAt }
// subTypeIds empty = the cloth's own measurements (no sub types).

/** Whether the profile is for this sub type (null = the cloth's own block). */
export const profileCovers = (profile, subTypeId) => (subTypeId
  ? profile.subTypeIds.includes(subTypeId)
  : profile.subTypeIds.length === 0);

/** The customer's profiles of this cloth for this sub type, newest change first. */
export const profilesFor = (profiles, clothTypeId, subTypeId) => profiles
  .filter((p) => p.clothTypeId === clothTypeId && profileCovers(p, subTypeId))
  .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

/** Profiles of the same cloth that are NOT for this sub type (other sub types' measurements). */
export const siblingProfiles = (profiles, clothTypeId, subTypeId) => profiles
  .filter((p) => p.clothTypeId === clothTypeId && !profileCovers(p, subTypeId) && p.subTypeIds.length > 0);

/** { measurementId: value } of a profile. */
export const valuesOf = (profile) => Object.fromEntries((profile?.measurements || []).map((m) => [m.measurementId, m.value]));

const cleanValues = (values) => Object.fromEntries(Object.entries(values || {})
  .map(([key, value]) => [key, String(value ?? '').trim()])
  .filter(([, value]) => value));

/** Whether two { measurementId: value } maps hold the same values (blank = none). */
export const sameValues = (a, b) => {
  const left = cleanValues(a);
  const right = cleanValues(b);
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => left[key] === right[key]);
};

/** "Kurta A, Kurta B" - the sub types a profile is for ("" for the cloth's own). */
export const subTypeNamesOf = (profile, subTypeNameById) => profile.subTypeIds
  .map((id) => subTypeNameById.get(id) || 'Sub type (inactive)')
  .join(', ');

/** "Self" / "Default" - the name is only worth showing when several are allowed. */
export const profileTitle = (profile, multiple) => (multiple ? profile.name : 'Saved measurements');
