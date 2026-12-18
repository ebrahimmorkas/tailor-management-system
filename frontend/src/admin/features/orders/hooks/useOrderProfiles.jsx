import { useCallback, useEffect, useRef, useState } from 'react';
import * as api from '../api/ordersApi';
import { BASE_BLOCK } from '../orderForm';
import {
  NO_PREFETCH,
  clearSectionsPrefill,
  effectiveProfile,
  fillSet,
  listSharedChanges,
  prefillBlock,
  prefillSection,
  profileChoice,
  sectionFromLastItem,
  willSave,
} from '../orderProfiles';
import { profilesFor, siblingProfiles, subTypeNamesOf } from '../../customerMeasurements/utils/profiles';
import PrefetchDialog from '../components/PrefetchDialog';
import ProfileScopeDialog from '../components/ProfileScopeDialog';
import SetProfileBar from '../components/SetProfileBar';

/**
 * The customer's saved measurements on the order form:
 *   - once the customer is picked (new order): asks what to fill the order
 *     with, then fills it - and every cloth / sub type added later
 *   - each measurement: which saved one it uses, "use Kurta A's", and
 *     whether it is saved back
 *   - saving: asks "all sub types or only this one" where shared values changed
 *
 * @param {Object} args
 * @param {boolean} args.isEdit
 * @param {string|null} args.orderId
 * @param {Object|null} args.customer
 * @param {Object|null} args.data - the order form data
 * @param {Map} args.typeById
 * @param {boolean} args.subTypesEnabled
 * @param {Object} args.designCatalog
 * @param {Object} args.fabricCatalog
 * @param {{ current: { selectedTypeIds, sections } }} args.latest
 * @param {Function} args.setSections
 * @param {Function} args.setSelectedTypeIds
 */
const useOrderProfiles = ({
  isEdit, orderId, customer, data, typeById, subTypesEnabled, designCatalog, fabricCatalog,
  latest, setSections, setSelectedTypeIds,
}) => {
  // { customerId, access, profiles, lastOrder } of the customer picked.
  const [info, setInfo] = useState(null);
  const [askPrefetch, setAskPrefetch] = useState(false);
  const [scopeRequest, setScopeRequest] = useState(null);
  const choices = useRef(NO_PREFETCH);
  const infoRef = useRef(null);
  const previousCustomer = useRef(undefined);
  const customerId = customer?._id || null;
  const loaded = !!data;

  useEffect(() => {
    infoRef.current = info;
  }, [info]);

  // Replaces one measurement set (nothing else changes identity).
  const updateSet = useCallback((typeId, blockKey, setId, update) => {
    setSections((prev) => {
      const section = prev[typeId];
      const block = section?.blocks[blockKey];
      if (!block) return prev;
      const sets = block.sets.map((set) => (set.id === setId ? update(set) : set));
      return { ...prev, [typeId]: { ...section, blocks: { ...section.blocks, [blockKey]: { ...block, sets } } } };
    });
  }, [setSections]);

  // A customer picked (or changed): load what the order can be filled from.
  useEffect(() => {
    if (!loaded) return undefined;
    const before = previousCustomer.current;
    previousCustomer.current = customerId;
    // Another customer: what was filled for the previous one goes.
    if (before !== undefined && before !== customerId) {
      choices.current = NO_PREFETCH;
      setSections((prev) => clearSectionsPrefill(prev));
    }
    if (!customerId) {
      setInfo(null);
      return undefined;
    }
    const controller = new AbortController();
    api.getCustomerPrefetch(customerId, { excludeOrderId: isEdit ? orderId : null }, controller.signal)
      .then((result) => {
        const next = { customerId, ...result };
        setInfo(next);
        infoRef.current = next;
        // Editing keeps the order as it is - nothing is asked.
        if (!isEdit && before !== customerId && (result.profiles.length || result.lastOrder)) setAskPrefetch(true);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setInfo(null);
      });
    return () => controller.abort();
  }, [loaded, customerId, isEdit, orderId, setSections]);

  const contextFor = useCallback((typeId) => ({
    typeId,
    choices: choices.current,
    profiles: infoRef.current?.profiles || [],
    lastItem: infoRef.current?.lastOrder?.items.find((item) => item.clothTypeId === typeId) || null,
    designCatalog,
    fabricCatalog,
  }), [designCatalog, fabricCatalog]);

  const hasChoices = () => Object.values(choices.current).some(Boolean) && !!infoRef.current;

  /** A cloth just added, filled as chosen. */
  const prefillNewSection = useCallback((section, typeId) => (
    hasChoices() ? prefillSection(section, contextFor(typeId)) : section
  ), [contextFor]);

  /** Sub types just added to a cloth, filled as chosen. */
  const prefillNewBlocks = useCallback((section, typeId, blockKeys) => {
    if (!hasChoices() || blockKeys.length === 0) return section;
    const ctx = contextFor(typeId);
    const blocks = { ...section.blocks };
    blockKeys.forEach((key) => {
      if (blocks[key]) blocks[key] = prefillBlock(blocks[key], { ...ctx, blockKey: key });
    });
    return { ...section, blocks };
  }, [contextFor]);

  const applyPrefetch = (picked) => {
    choices.current = picked;
    setAskPrefetch(false);
    const { selectedTypeIds, sections } = latest.current;
    const ids = [...selectedTypeIds];
    const next = { ...sections };
    if (picked.clothes && info?.lastOrder) {
      info.lastOrder.items.forEach((item) => {
        const clothType = typeById.get(item.clothTypeId);
        if (!clothType || ids.includes(clothType._id)) return;
        ids.push(clothType._id);
        next[clothType._id] = sectionFromLastItem(clothType, item, subTypesEnabled, fabricCatalog.on);
      });
    }
    ids.forEach((id) => {
      if (next[id]) next[id] = prefillSection(next[id], contextFor(id));
    });
    setSelectedTypeIds(ids);
    setSections(next);
  };

  // --- Each measurement's bar --------------------------------------------
  const access = info?.access;
  const multiple = !!access?.multiple;
  const profiles = info?.profiles;
  const renderSetExtra = useCallback((typeId, blockKey, set, index, idPrefix) => {
    if (!access?.read || !profiles) return null;
    const subTypeId = blockKey === BASE_BLOCK ? null : blockKey;
    const clothType = typeById.get(typeId);
    const names = new Map((clothType?.subTypes || []).map((s) => [s._id, s.name]));
    const own = profilesFor(profiles, typeId, subTypeId);
    const siblings = subTypeId
      ? siblingProfiles(profiles, typeId, subTypeId).map((profile) => ({ profile, label: subTypeNamesOf(profile, names) }))
      : [];
    const saveOpts = { multiple, isEdit };
    const target = effectiveProfile(set, profiles, typeId, blockKey, multiple);
    const where = subTypeId ? names.get(subTypeId) || 'this sub type' : clothType?.name || 'this cloth';
    let saveHint;
    if (target) saveHint = `Updates the saved ${target.subTypeIds.length > 1 ? `measurements of ${subTypeNamesOf(target, names)}` : 'measurements'}${multiple ? ` “${target.name}”` : ''}.`;
    else saveHint = `Saved as ${multiple ? 'new' : 'the'} measurements for ${where}.`;
    if (!access.write && own.length === 0 && siblings.length === 0) return null;
    return (
      <SetProfileBar
        idPrefix={idPrefix}
        own={own}
        siblings={siblings}
        profileId={set.profileId || null}
        multiple={multiple}
        canSave={!!access.write}
        save={willSave(set, index, saveOpts)}
        saveHint={saveHint}
        onUse={(profile) => updateSet(typeId, blockKey, set.id, (current) => fillSet(current, profile, !current.description.trim()))}
        onSaveChange={(checked) => updateSet(typeId, blockKey, set.id, (current) => ({ ...current, saveProfile: checked }))}
      />
    );
  }, [access, profiles, multiple, isEdit, typeById, updateSet]);

  // --- Saving ------------------------------------------------------------
  /**
   * Before saving: null = go ahead; else the dialog is shown and onConfirm
   * is called with the answers.
   */
  const askScopes = (onConfirm) => {
    if (!access?.write) return false;
    const { selectedTypeIds, sections } = latest.current;
    const items = listSharedChanges({ selectedTypeIds, sections, typeById, profiles: profiles || [], multiple, isEdit });
    if (items.length === 0) return false;
    setScopeRequest({ items, onConfirm });
    return true;
  };

  /** The payload's per-set choice (null when saved measurements are not in use). */
  const profileOfFor = (scopes = {}) => {
    if (!access?.write || !customerId) return null;
    return (typeId, blockKey, set, index) => profileChoice(set, index, { typeId, blockKey, profiles: profiles || [], multiple, isEdit, scopes });
  };

  const dialogs = (
    <>
      {askPrefetch && info && (
        <PrefetchDialog
          customerName={customer?.name || 'this customer'}
          profileCount={access?.read ? info.profiles.length : 0}
          lastOrder={info.lastOrder ? {
            orderNumber: info.lastOrder.orderNumber,
            orderDate: info.lastOrder.orderDate,
            clothNames: info.lastOrder.items.map((item) => typeById.get(item.clothTypeId)?.name).filter(Boolean),
          } : null}
          offer={{ fabrics: fabricCatalog.on, designs: !!(data?.features?.embroidery || data?.features?.makkhi) }}
          hasClothes={latest.current.selectedTypeIds.length > 0}
          onApply={applyPrefetch}
          onSkip={() => setAskPrefetch(false)}
        />
      )}
      {scopeRequest && (
        <ProfileScopeDialog
          items={scopeRequest.items}
          saving={false}
          onCancel={() => setScopeRequest(null)}
          onConfirm={(scopes) => {
            const { onConfirm } = scopeRequest;
            setScopeRequest(null);
            onConfirm(scopes);
          }}
        />
      )}
    </>
  );

  return { renderSetExtra, prefillNewSection, prefillNewBlocks, askScopes, profileOfFor, dialogs };
};

export default useOrderProfiles;
