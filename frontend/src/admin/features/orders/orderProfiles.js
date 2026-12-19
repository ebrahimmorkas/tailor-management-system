// The customer's saved measurements (Customer Measurements) on the order
// form - pure helpers (no React).
//
// A measurement set may carry, besides orderForm.js's fields:
//   profileId:   string | null  - the saved measurement it was filled from / saves to
//   prefilled:   boolean        - filled automatically and not typed in since
//   touched:     boolean        - a measurement or the description was typed
//   saveProfile: boolean | undefined - the user's "save to the customer's
//                measurements" choice; undefined = the default (defaultSave)
//
// Prefetch choices: { measurements, notes, clothes, fabrics, designs }
// (prices are never taken - they always come from today's masters).

import { BASE_BLOCK, createSet, createSection, hasSubTypes, setHasMeasurements, withSubTypes } from './orderForm';
import { fabricLineFromSaved, fitFabricPieces, FABRIC_SOURCES } from './orderFabrics';
import { profilesFor, valuesOf, sameValues } from '../customerMeasurements/utils/profiles';

export const NO_PREFETCH = Object.freeze({ measurements: false, notes: false, clothes: false, fabrics: false, designs: false });

const subTypeOf = (blockKey) => (blockKey === BASE_BLOCK ? null : blockKey);

/** The saved measurement this set saves to (null = a new one). */
export const effectiveProfile = (set, profiles, typeId, blockKey, multiple) => {
  if (set.profileId) return profiles.find((p) => p._id === set.profileId) || null;
  if (multiple) return null;
  return profilesFor(profiles, typeId, subTypeOf(blockKey))[0] || null;
};

/**
 * Whether the set is saved to the customer's measurements when the user has
 * not chosen: one per sub type - only its first measurement; several
 * allowed - each one. Editing an order: only what was typed in.
 */
export const defaultSave = (set, index, { multiple, isEdit }) => {
  if (isEdit) return !!set.touched;
  return multiple || index === 0;
};

export const willSave = (set, index, opts) => (set.saveProfile === undefined ? defaultSave(set, index, opts) : set.saveProfile);

/** The set filled from a saved measurement (notes too when asked). */
export const fillSet = (set, profile, notes) => ({
  ...set,
  values: valuesOf(profile),
  description: notes && profile.description ? profile.description : set.description,
  profileId: profile._id,
  prefilled: true,
  touched: false,
});

/** A set filled automatically, emptied again (another customer was picked). */
const clearPrefill = (set) => (set.prefilled && !set.touched
  ? { ...set, values: {}, description: '', profileId: null, prefilled: false, saveProfile: undefined }
  : { ...set, profileId: null, saveProfile: undefined });

/** Every set's link to the previous customer's measurements dropped (prefilled values cleared). */
export const clearSectionsPrefill = (sections) => Object.fromEntries(Object.entries(sections).map(([typeId, section]) => [
  typeId,
  {
    ...section,
    blocks: Object.fromEntries(Object.entries(section.blocks).map(([key, block]) => [key, { ...block, sets: block.sets.map(clearPrefill) }])),
  },
]));

const tagsFromLast = (tags, catalog) => (tags || [])
  .filter((tag) => catalog?.byId.has(tag.designId))
  .map((tag) => ({ id: tag.designId, quantity: String(tag.pieces) }));

// The last order's fabric rows for a set of `quantity` pieces (that order
// may have had more or fewer pieces, so the rows are fitted to this one).
const fabricsFromLast = (lines, fabricCatalog, quantity) => fitFabricPieces((lines || [])
  .filter((line) => line.source !== FABRIC_SOURCES.shop || fabricCatalog.byId.has(line.fabricId))
  .map((line) => fabricLineFromSaved({ ...line, metersBrought: null, rolls: [] })), quantity);

/**
 * The block's sets with what was chosen: the first empty set from the saved
 * measurement for its sub type; fabric / designs from the same sub type of
 * the last order, set by set.
 */
export const prefillBlock = (block, { typeId, blockKey, choices, profiles, lastItem, designCatalog, fabricCatalog }) => {
  const lastBlock = lastItem?.blocks.find((b) => (b.subTypeId || BASE_BLOCK) === blockKey) || null;
  const profile = choices.measurements || choices.notes ? profilesFor(profiles, typeId, subTypeOf(blockKey))[0] : null;
  const sets = block.sets.map((set, index) => {
    let next = set;
    if (index === 0 && profile && !set.touched && !setHasMeasurements(set)) {
      next = choices.measurements
        ? fillSet(next, profile, choices.notes)
        : { ...next, description: profile.description || next.description, profileId: profile._id, prefilled: true };
    }
    const lastSet = lastBlock?.sets[index];
    if (lastSet && choices.designs) {
      next = { ...next, embroideries: tagsFromLast(lastSet.embroideries, designCatalog.embroidery), makkhis: tagsFromLast(lastSet.makkhis, designCatalog.makkhi) };
    }
    if (lastSet && choices.fabrics && fabricCatalog.on) {
      const lines = fabricsFromLast(lastSet.fabrics, fabricCatalog, next.quantity);
      if (lines.length) next = { ...next, fabrics: lines };
    }
    return next;
  });
  return { ...block, sets };
};

/** A section with every block prefilled. */
export const prefillSection = (section, ctx) => ({
  ...section,
  ...(ctx.choices.designs && ctx.lastItem ? { includeEmbroidery: ctx.lastItem.includeEmbroidery || section.includeEmbroidery, includeMakkhi: ctx.lastItem.includeMakkhi || section.includeMakkhi } : {}),
  blocks: Object.fromEntries(Object.entries(section.blocks).map(([blockKey, block]) => [
    blockKey,
    prefillBlock(block, { ...ctx, blockKey, lastItem: ctx.lastItem }),
  ])),
});

/**
 * A new section shaped like the last order's cloth: its sub types (those
 * still active) and as many measurement sets with the same quantities.
 */
export const sectionFromLastItem = (clothType, lastItem, subTypesEnabled, fabricsOn) => {
  let section = createSection(clothType, subTypesEnabled, fabricsOn);
  if (hasSubTypes(clothType, subTypesEnabled)) {
    const active = new Set(clothType.subTypes.map((s) => s._id));
    const ids = lastItem.blocks.map((b) => b.subTypeId).filter((id) => id && active.has(id));
    if (ids.length) section = withSubTypes({ ...section, subTypeIds: [], blocks: {} }, ids, fabricsOn);
  }
  const blocks = Object.fromEntries(Object.entries(section.blocks).map(([key, block]) => {
    const lastBlock = lastItem.blocks.find((b) => (b.subTypeId || BASE_BLOCK) === key);
    if (!lastBlock) return [key, block];
    const sets = lastBlock.sets.map((lastSet) => {
      const set = createSet(fabricsOn);
      const quantity = String(lastSet.quantity);
      return { ...set, quantity, fabrics: set.fabrics.map((line) => ({ ...line, pieces: quantity })) };
    });
    return [key, { ...block, sets: sets.length ? sets : block.sets }];
  }));
  return { ...section, blocks };
};

/**
 * Sets whose saved measurement is shared with other sub types and whose
 * values changed - for each the user says "all of them" or "only this one":
 * [{ key, typeId, blockKey, setId, clothName, subTypeName, otherNames }]
 */
export const listSharedChanges = ({ selectedTypeIds, sections, typeById, profiles, multiple, isEdit }) => {
  const found = [];
  selectedTypeIds.forEach((typeId) => {
    const section = sections[typeId];
    const clothType = typeById.get(typeId);
    if (!section || !clothType) return;
    const names = new Map(clothType.subTypes.map((s) => [s._id, s.name]));
    Object.entries(section.blocks).forEach(([blockKey, block]) => {
      if (blockKey === BASE_BLOCK) return;
      block.sets.forEach((set, index) => {
        if (!willSave(set, index, { multiple, isEdit })) return;
        const profile = effectiveProfile(set, profiles, typeId, blockKey, multiple);
        if (!profile) return;
        const others = profile.subTypeIds.filter((id) => id !== blockKey);
        if (others.length === 0) return;
        const changed = !sameValues(valuesOf(profile), set.values) || (profile.description || '') !== set.description.trim();
        if (!changed) return;
        found.push({
          key: `${typeId}:${blockKey}:${set.id}`,
          typeId,
          blockKey,
          setId: set.id,
          clothName: clothType.name,
          subTypeName: names.get(blockKey) || 'this sub type',
          otherNames: others.map((id) => names.get(id) || 'another sub type'),
          setNumber: index + 1,
        });
      });
    });
  });
  return found;
};

/**
 * The `profile` field of one set in the order body.
 * scopes: { [key from listSharedChanges]: 'ALL' | 'ONLY_THIS' }
 */
export const profileChoice = (set, index, { typeId, blockKey, profiles, multiple, isEdit, scopes }) => {
  if (!willSave(set, index, { multiple, isEdit })) return { action: 'SKIP', profileId: null, scope: 'ALL', name: null };
  const profile = effectiveProfile(set, profiles, typeId, blockKey, multiple);
  return {
    action: 'SAVE',
    profileId: profile?._id || null,
    scope: scopes[`${typeId}:${blockKey}:${set.id}`] || 'ALL',
    name: null,
  };
};
