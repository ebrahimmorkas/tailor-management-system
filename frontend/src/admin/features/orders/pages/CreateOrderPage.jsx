import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../api/ordersApi';
import ClothSection, { ClothSectionTitle } from '../components/ClothSection';
import { clothColorAt } from '../orderColors';
import CustomerPicker from '../../customers/components/CustomerPicker';
import useOrderProfiles from '../hooks/useOrderProfiles';
import {
  createSection,
  withSubTypes,
  sectionHasData,
  blockHasData,
  setHasData,
  setHasMeasurements,
  sanitizeQuantity,
  sanitizeAmount,
  sanitizeDescription,
  sectionTotals,
  includedDesigns,
  sectionHasErrors,
  sectionHasTags,
  DESIGN_KINDS,
  DESIGN_KIND_BY_KEY,
  formatAmount,
  buildOrderPayload,
  setHasFabricData,
  formStateFromOrder,
  listClothProblems,
  BASE_BLOCK,
} from '../orderForm';
import { focusField, clearFieldHighlight } from '../../../../utils/focusField';
import { rollUsage, copyFabricLines } from '../orderFabrics';
import { EMPTY_PAYMENT, paymentFromSaved, paymentSummary, paymentPayload } from '../orderPayment';
import PaymentFields from '../components/PaymentFields';
import InputField from '../../../../components/common/InputField/InputField';
import { useToast, useErrorToast } from '../../../../components/common/Toast';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import Button from '../../../../components/common/Buttons/Button';
import Accordion from '../../../../components/common/Accordion/Accordion';
import Tooltip from '../../../../components/common/Tooltip/Tooltip';
import { DeleteIcon } from '../../../../components/common/tables/actionIcons';
import Alert from '../../../../components/common/Alert/Alert';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import AccessState from '../../../../components/common/AccessState';
import ConfirmDialog from '../../../../components/common/ConfirmDialog';
import Badge from '../../../../components/common/Badge/Badge';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { formatZonedDate, toDateInputValue } from '../../../../utils/zonedDate';
import { dateToDay, dayToDate, startOfToday } from '../../../../utils/date';
import DatePicker from '../../../../components/common/DatePicker/DatePicker';
import { orderCustomerText } from '../../../../components/common/OrderCustomerLabel';

const TAG_FIELDS = new Set(DESIGN_KINDS.map((design) => design.field));

// Most problems listed at once under the form (the rest show as they are fixed).
const PROBLEMS_SHOWN_MAX = 15;

const listNames = (names) => (names.length <= 1
  ? names.join('')
  : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

const Panel = ({ title, description, children }) => (
  <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
    <div className="mb-3">
      <h2 className="text-base font-semibold text-gray-900">{title}</h2>
      {description && <p className="text-sm text-gray-500">{description}</p>}
    </div>
    {children}
  </section>
);

const ORDER_NUMBER_PATTERN = /[^A-Z0-9/-]/g;

/**
 * Create Order:
 *   1. the customer - picked from Customers, or added here (saved at once);
 *   2. the clothes - several Types of Clothes at once; one accordion item per
 *      cloth, in the order they were picked (several can be open; everything
 *      starts closed and is opened by hand);
 *   3. per cloth - its sub types (the first pre-selected) and a block per
 *      selected sub type (or one block when the cloth has no sub types);
 *   4. per block - one amount (worked out from the master prices: pieces x
 *      price for one piece + tagged pieces x design price; can be typed
 *      over) and one or more measurement sets ("2 kurtas this size, 1 that
 *      size"), each with quantity (required), every Measurement Master field
 *      and a description; a set can copy another set's measurements. The
 *      cloth's total quantity / subtotal are worked out, never typed.
 *   5. per cloth - "Include Embroidery / Makkhi" (when that master is
 *      assigned, whatever its flags); then each set can tag designs with how
 *      many of its pieces use each (a piece has at most one of each kind).
 *      Unticking asks, then only hides the tags.
 *   6. per set - its fabrics (when the vendor has Fabric Master): shop
 *      fabric (priced per meter, cut from picked rolls while stock is kept)
 *      or the customer's own (with the meters they brought); their pieces add
 *      up to the set's quantity. Without Fabric Master only the customer's
 *      own cloth can be noted, and it is optional.
 *   7. the payment - an optional advance and how the advance / the rest is
 *      paid (GPay or Cash, optional).
 *   8. Save - checked and priced again on the server; the rolls are cut and
 *      the order number given (or typed, when Company Settings says so).
 * Cloths and their sub types share a colour; sub types are labelled as such.
 * Removing a cloth, sub type or set that has typed data asks first, and so
 * does copying over measurements already typed.
 *
 * Edit mode (orderId given): the same screen filled from the saved order.
 * Everything can change except the order number and date. What the order
 * already has keeps its saved price (the server sends those prices in the
 * lists); only what is added takes today's master price. The rolls offered
 * include what this order already cuts, and stock follows the change.
 *
 * @param {string} [props.orderId] - edit this order (encoded id); none = a new order
 * @param {string} props.basePath - the Orders page URL (/admin/orders) - list, view and edit live under it
 */
const CreateOrderPage = ({ orderId = null, basePath }) => {
  const isEdit = !!orderId;
  const navigate = useNavigate();
  const access = useModuleAccess('ORDERS');
  const canGiveWork = useModuleAccess('WORK_ASSIGNMENT').can('create');
  const canCreate = access.can(isEdit ? 'edit' : 'create');
  const canViewList = access.can('view');
  const toast = useToast();
  const toastErrors = useErrorToast();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [customer, setCustomer] = useState(null);
  const [selectedTypeIds, setSelectedTypeIds] = useState([]);
  const [sections, setSections] = useState({});
  const [openTypeIds, setOpenTypeIds] = useState([]);
  const [orderNumber, setOrderNumber] = useState('');
  // The day promised to the customer (a Date, or null).
  const [deliveryDate, setDeliveryDate] = useState(null);
  const [payment, setPayment] = useState(EMPTY_PAYMENT);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // After a save with mistakes: list them (live - each disappears once fixed).
  const [showProblems, setShowProblems] = useState(false);
  // Sections to open so a problem can be seen: { [typeId]: { blockKeys, setIds } }.
  const [reveal, setReveal] = useState(null);
  // The last order saved here: { orderNumber, totalAmount }.
  const [lastSaved, setLastSaved] = useState(null);
  // Edit mode: the order as loaded ({ orderNumber, orderDate, status }).
  const [editedOrder, setEditedOrder] = useState(null);
  // fabricId -> Promise of its rolls in stock (dropped after a save attempt).
  const rollsCache = useRef(new Map());
  // What waits for "are you sure?":
  //   { kind: 'types', nextIds, names } | { kind: 'subTypes', typeId, nextIds, names }
  //   { kind: 'set', typeId, blockKey, setId, names }
  //   { kind: 'copy', typeId, blockKey, targetSetId, sourceSetId, targetName, sourceName }
  //   { kind: 'include', typeId, designKind }
  const [pendingRemoval, setPendingRemoval] = useState(null);

  // Latest form state for the handlers below, which stay stable (so typing in
  // one section never re-renders the others).
  const latest = useRef({ selectedTypeIds, sections });
  useEffect(() => {
    latest.current = { selectedTypeIds, sections };
  }, [selectedTypeIds, sections]);

  useEffect(() => {
    if (!canCreate || access.readOnly) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    const request = isEdit ? api.getOrderForEdit(orderId, controller.signal) : api.getOrderFormData(controller.signal);
    request
      .then((result) => {
        if (isEdit) {
          const { order, ...formData } = result;
          const state = formStateFromOrder(order);
          setEditedOrder({ orderNumber: order.orderNumber, orderDate: order.orderDate, status: order.status });
          setDeliveryDate(dayToDate(toDateInputValue(order.deliveryDate)));
          setPayment(paymentFromSaved(order.payment));
          setCustomer(state.customer);
          setSelectedTypeIds(state.selectedTypeIds);
          setSections(state.sections);
          setOpenTypeIds([]);
          setData(formData);
        } else {
          setData(result);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err?.message || 'Could not load the order form.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [canCreate, access.readOnly, reloadKey, isEdit, orderId]);

  const clothTypes = useMemo(() => data?.clothTypes || [], [data]);
  const typeById = useMemo(() => new Map(clothTypes.map((type) => [type._id, type])), [clothTypes]);
  const subTypesEnabled = !!data?.features?.subTypes;
  const limits = data?.limits;
  const measurementFields = useMemo(
    () => (data?.measurements || []).map((m) => ({ key: m._id, label: m.name, placeholder: m.code })),
    [data]
  );
  const designsAvailable = useMemo(
    () => ({ embroidery: !!data?.features?.embroidery, makkhi: !!data?.features?.makkhi }),
    [data]
  );
  // { embroidery: { items, byId }, makkhi: { items, byId } } - stable while the data is.
  const designCatalog = useMemo(() => {
    const catalogOf = (items = []) => ({ items, byId: new Map(items.map((item) => [item._id, item])) });
    return { embroidery: catalogOf(data?.embroideries), makkhi: catalogOf(data?.makkhis) };
  }, [data]);
  const clothOptions = useMemo(() => clothTypes.map((type) => ({ value: type._id, label: type.name })), [clothTypes]);
  // { on, stockTracked, items, byId } - see orderFabrics.js.
  const fabricCatalog = useMemo(() => {
    const items = data?.fabrics || [];
    return {
      on: !!data?.features?.fabrics,
      stockTracked: !!data?.features?.fabricStock,
      items,
      byId: new Map(items.map((fabric) => [fabric._id, fabric])),
    };
  }, [data]);
  const fabricsOn = fabricCatalog.on;
  const isManualNumber = data?.orderNumber?.generationMode === 'manual';

  // A fabric's rolls in stock, loaded once per fabric while picking.
  const loadRolls = useCallback((fabricId) => {
    if (!rollsCache.current.has(fabricId)) {
      // Editing: the rolls as free for THIS order (what it already cuts included).
      const request = isEdit ? api.getOrderFabricRolls(orderId, fabricId) : api.getFabricRolls(fabricId);
      const promise = request.then((result) => result.rolls);
      promise.catch(() => rollsCache.current.delete(fabricId));
      rollsCache.current.set(fabricId, promise);
    }
    return rollsCache.current.get(fabricId);
  }, [isEdit, orderId]);

  // Meters every other fabric row of this order takes from each roll.
  const getRollUsage = useCallback((lineId) => rollUsage(latest.current.sections, lineId), []);

  // The customer's saved measurements: prefetching, each set's choice, saving.
  const profilesUi = useOrderProfiles({
    isEdit, orderId, customer, data, typeById, subTypesEnabled, designCatalog, fabricCatalog,
    latest, setSections, setSelectedTypeIds,
  });
  const { prefillNewSection, prefillNewBlocks } = profilesUi;

  // --- Clothes ------------------------------------------------------------
  const applyTypes = useCallback((nextIds) => {
    setSelectedTypeIds(nextIds);
    // Newly added clothes start closed; removed ones leave the open list.
    setOpenTypeIds((prev) => {
      const kept = prev.filter((id) => nextIds.includes(id));
      return kept.length === prev.length ? prev : kept;
    });
    setSections((prev) => {
      const next = {};
      nextIds.forEach((id) => {
        next[id] = prev[id] || prefillNewSection(createSection(typeById.get(id), subTypesEnabled, fabricsOn), id);
      });
      return next;
    });
  }, [typeById, subTypesEnabled, fabricsOn, prefillNewSection]);

  const requestTypes = useCallback((nextIds) => {
    const { selectedTypeIds: current, sections: currentSections } = latest.current;
    const filledRemoved = current.filter((id) => !nextIds.includes(id) && sectionHasData(currentSections[id]));
    if (filledRemoved.length) {
      setPendingRemoval({ kind: 'types', nextIds, names: filledRemoved.map((id) => typeById.get(id)?.name || 'this cloth') });
    } else {
      applyTypes(nextIds);
    }
  }, [applyTypes, typeById]);

  const removeType = useCallback((typeId) => {
    requestTypes(latest.current.selectedTypeIds.filter((id) => id !== typeId));
  }, [requestTypes]);

  // --- Sub types ----------------------------------------------------------
  const applySubTypes = useCallback((typeId, nextIds) => {
    setSections((prev) => {
      const section = prev[typeId];
      if (!section) return prev;
      const added = nextIds.filter((id) => !section.blocks[id]);
      return { ...prev, [typeId]: prefillNewBlocks(withSubTypes(section, nextIds, fabricsOn), typeId, added) };
    });
  }, [fabricsOn, prefillNewBlocks]);

  const requestSubTypes = useCallback((typeId, nextIds) => {
    const section = latest.current.sections[typeId];
    if (!section) return;
    const filledRemoved = section.subTypeIds.filter((id) => !nextIds.includes(id) && blockHasData(section.blocks[id]));
    if (filledRemoved.length) {
      const subTypeNames = new Map((typeById.get(typeId)?.subTypes || []).map((s) => [s._id, s.name]));
      setPendingRemoval({ kind: 'subTypes', typeId, nextIds, names: filledRemoved.map((id) => subTypeNames.get(id) || 'this sub type') });
    } else {
      applySubTypes(typeId, nextIds);
    }
  }, [applySubTypes, typeById]);

  const removeSubType = useCallback((typeId, subTypeId) => {
    const section = latest.current.sections[typeId];
    if (section) requestSubTypes(typeId, section.subTypeIds.filter((id) => id !== subTypeId));
  }, [requestSubTypes]);

  // --- Values -------------------------------------------------------------
  // Replaces one block of one section (nothing else changes identity).
  const updateBlock = useCallback((typeId, blockKey, update) => {
    setSections((prev) => {
      const section = prev[typeId];
      const block = section?.blocks[blockKey];
      if (!block) return prev;
      return { ...prev, [typeId]: { ...section, blocks: { ...section.blocks, [blockKey]: update(block) } } };
    });
  }, []);

  // Replaces one set of one block (nothing else changes identity).
  const updateSet = useCallback((typeId, blockKey, setId, update) => {
    updateBlock(typeId, blockKey, (block) => ({
      ...block,
      sets: block.sets.map((set) => (set.id === setId ? update(set) : set)),
    }));
  }, [updateBlock]);

  const changeSetValue = useCallback((typeId, blockKey, setId, measurementId, value) => {
    if (!limits) return;
    const text = value.slice(0, limits.measurementValueMaxLength);
    updateSet(typeId, blockKey, setId, (set) => ({ ...set, touched: true, values: { ...set.values, [measurementId]: text } }));
  }, [limits, updateSet]);

  const changeSetField = useCallback((typeId, blockKey, setId, field, rawValue) => {
    if (!limits) return;
    let value;
    if (field === 'quantity') value = sanitizeQuantity(rawValue, limits);
    else if (field === 'description') value = sanitizeDescription(rawValue, limits);
    else return;
    updateSet(typeId, blockKey, setId, (set) => {
      // One fabric row takes every piece, so it follows the quantity.
      if (field === 'quantity' && set.fabrics.length === 1 && value) {
        return { ...set, quantity: value, fabrics: [{ ...set.fabrics[0], pieces: value }] };
      }
      return { ...set, [field]: value, ...(field === 'description' ? { touched: true } : {}) };
    });
  }, [limits, updateSet]);

  const changeFabrics = useCallback((typeId, blockKey, setId, fabrics) => {
    updateSet(typeId, blockKey, setId, (set) => ({ ...set, fabrics }));
  }, [updateSet]);

  // A block's amount: text typed over the calculated one, or null to go back
  // to the calculated one.
  const changeBlockAmount = useCallback((typeId, blockKey, rawValue) => {
    if (!limits) return;
    const amount = rawValue === null ? null : sanitizeAmount(rawValue, limits);
    updateBlock(typeId, blockKey, (block) => (block.amount === amount ? block : { ...block, amount }));
  }, [limits, updateBlock]);

  // --- Embroidery / Makkhi ------------------------------------------------
  const applyInclude = useCallback((typeId, designKind, checked) => {
    const { includeKey } = DESIGN_KIND_BY_KEY[designKind];
    setSections((prev) => (prev[typeId] ? { ...prev, [typeId]: { ...prev[typeId], [includeKey]: checked } } : prev));
  }, []);

  // Unticking with tags asks first - and then only hides them.
  const requestInclude = useCallback((typeId, designKind, checked) => {
    if (!DESIGN_KIND_BY_KEY[designKind]) return;
    const section = latest.current.sections[typeId];
    if (!section) return;
    if (!checked && sectionHasTags(section, designKind)) setPendingRemoval({ kind: 'include', typeId, designKind });
    else applyInclude(typeId, designKind, checked);
  }, [applyInclude]);

  const changeTags = useCallback((typeId, blockKey, setId, field, tags) => {
    if (!TAG_FIELDS.has(field)) return;
    updateSet(typeId, blockKey, setId, (set) => ({ ...set, [field]: tags }));
  }, [updateSet]);

  // --- Measurement sets ---------------------------------------------------
  const addSet = useCallback((typeId, blockKey, newSet) => {
    if (!limits) return;
    updateBlock(typeId, blockKey, (block) => (
      block.sets.length >= limits.measurementSetsMax ? block : { ...block, sets: [...block.sets, newSet] }
    ));
  }, [limits, updateBlock]);

  // Always keeps at least one set.
  const applyRemoveSet = useCallback((typeId, blockKey, setId) => {
    updateBlock(typeId, blockKey, (block) => (
      block.sets.length <= 1 ? block : { ...block, sets: block.sets.filter((set) => set.id !== setId) }
    ));
  }, [updateBlock]);

  const requestRemoveSet = useCallback((typeId, blockKey, setId, label) => {
    const set = latest.current.sections[typeId]?.blocks[blockKey]?.sets.find((s) => s.id === setId);
    if (!set) return;
    if (setHasData(set)) setPendingRemoval({ kind: 'set', typeId, blockKey, setId, names: [label] });
    else applyRemoveSet(typeId, blockKey, setId);
  }, [applyRemoveSet]);

  // Copies the measurements and the fabrics (fabric, pieces, meters - the
  // rolls are picked again); not quantity, tags or description.
  const applyCopySet = useCallback((typeId, blockKey, targetSetId, sourceSetId) => {
    updateBlock(typeId, blockKey, (block) => {
      const source = block.sets.find((set) => set.id === sourceSetId);
      if (!source) return block;
      return {
        ...block,
        sets: block.sets.map((set) => (set.id === targetSetId
          ? { ...set, values: { ...source.values }, fabrics: copyFabricLines(source.fabrics) }
          : set)),
      };
    });
  }, [updateBlock]);

  const requestCopySet = useCallback((typeId, blockKey, targetSetId, sourceSetId) => {
    const sets = latest.current.sections[typeId]?.blocks[blockKey]?.sets || [];
    const targetIndex = sets.findIndex((set) => set.id === targetSetId);
    const sourceIndex = sets.findIndex((set) => set.id === sourceSetId);
    if (targetIndex < 0 || sourceIndex < 0) return;
    if (setHasMeasurements(sets[targetIndex]) || setHasFabricData(sets[targetIndex])) {
      setPendingRemoval({
        kind: 'copy',
        typeId,
        blockKey,
        targetSetId,
        sourceSetId,
        targetName: `Measurement ${targetIndex + 1}`,
        sourceName: `Measurement ${sourceIndex + 1}`,
      });
    } else {
      applyCopySet(typeId, blockKey, targetSetId, sourceSetId);
    }
  }, [applyCopySet]);

  // Per cloth: total quantity, subtotal (cents) and whether something needs fixing.
  const sectionSummaries = useMemo(() => {
    const summaries = {};
    if (!limits) return summaries;
    Object.entries(sections).forEach(([typeId, section]) => {
      const clothType = typeById.get(typeId);
      if (!clothType) return;
      const include = includedDesigns(section, designsAvailable);
      summaries[typeId] = {
        ...sectionTotals(section, clothType, include, designCatalog, fabricCatalog),
        hasErrors: sectionHasErrors(section, limits, designsAvailable, fabricCatalog),
      };
    });
    return summaries;
  }, [sections, limits, designsAvailable, designCatalog, fabricCatalog, typeById]);

  // --- Saving -------------------------------------------------------------
  const resetForm = () => {
    setCustomer(null);
    setSelectedTypeIds([]);
    setSections({});
    setOpenTypeIds([]);
    setOrderNumber('');
    setDeliveryDate(null);
    setPayment(EMPTY_PAYMENT);
    setShowProblems(false);
    setReveal(null);
  };

  const grandTotalCents = selectedTypeIds.reduce((sum, id) => sum + (sectionSummaries[id]?.amountCents || 0), 0);
  const paymentFigures = paymentSummary(payment, grandTotalCents);

  // Every mistake still to fix before the order can be saved, in screen
  // order: [{ key, where, message, fieldId, reveal }] - each says exactly
  // where it is and which field to go to.
  const paymentError = paymentFigures.error;
  const collectProblems = useCallback(() => {
    if (!data) return [];
    const list = [];
    const add = (where, message, fieldId) => list.push({ key: fieldId, where, message, fieldId, reveal: null });
    if (isManualNumber && !orderNumber.trim()) add('Order number', 'Enter the order number.', 'order-number');
    if (data.features.customers.search && !customer) add('Customer', 'Choose the customer, or add a new one.', 'order-customer');
    if (selectedTypeIds.length === 0) add('Clothes', 'Select at least one cloth.', 'order-clothes');
    list.push(...listClothProblems({
      selectedTypeIds, sections, typeById, subTypesEnabled, limits, available: designsAvailable, fabricCatalog,
    }));
    if (selectedTypeIds.length && paymentError) add('Payment', paymentError, 'order-advance');
    return list;
  }, [data, isManualNumber, orderNumber, customer, selectedTypeIds, sections, typeById, subTypesEnabled, limits, designsAvailable, fabricCatalog, paymentError]);
  const problems = useMemo(() => (showProblems ? collectProblems() : []), [showProblems, collectProblems]);

  // The field glowing after "go to this problem": it keeps glowing until its
  // problem is fixed (or another one is opened), and stops when leaving the page.
  const [glowingFieldId, setGlowingFieldId] = useState(null);
  useEffect(() => {
    if (glowingFieldId && !problems.some((problem) => problem.fieldId === glowingFieldId)) {
      clearFieldHighlight();
      setGlowingFieldId(null);
    }
  }, [glowingFieldId, problems]);
  useEffect(() => clearFieldHighlight, []);

  // Opens every cloth / sub type / measurement holding one of these problems.
  const revealProblems = (list) => {
    const byType = {};
    list.forEach(({ reveal: target }) => {
      if (!target?.typeId) return;
      if (!byType[target.typeId]) byType[target.typeId] = { blockKeys: [], setIds: [] };
      if (target.blockKey && target.blockKey !== BASE_BLOCK) byType[target.typeId].blockKeys.push(target.blockKey);
      if (target.setId) byType[target.typeId].setIds.push(target.setId);
    });
    const typeIds = Object.keys(byType);
    if (!typeIds.length) return;
    setOpenTypeIds((prev) => [...new Set([...prev, ...typeIds])]);
    setReveal(byType);
  };

  // Takes the user to the field of one problem (opening what hides it) and highlights it.
  const goToProblem = (problem, openAlso = [problem]) => {
    revealProblems(openAlso);
    setGlowingFieldId(problem.fieldId);
    focusField(problem.fieldId);
  };

  // scopes: the answers to "all sub types or only this one" (asked first when needed).
  const handleSave = async (scopes = null) => {
    const found = collectProblems();
    if (found.length) {
      setShowProblems(true);
      setSaveError('');
      goToProblem(found[0], found);
      toastErrors(found.map((problem) => `${problem.where}: ${problem.message}`));
      return;
    }
    setShowProblems(false);
    if (!scopes && profilesUi.askScopes((answers) => handleSave(answers))) return;
    setSaving(true);
    setSaveError('');
    try {
      const payload = buildOrderPayload({
        orderNumber: isManualNumber ? orderNumber.trim() : null,
        customer,
        deliveryDate: dateToDay(deliveryDate),
        payment: paymentPayload(payment, grandTotalCents),
        selectedTypeIds,
        sections,
        available: designsAvailable,
        fabricCatalog,
        profileOf: profilesUi.profileOfFor(scopes || {}),
      });
      if (isEdit) {
        // The order number never changes - it is not sent.
        const { customerId, items, deliveryDate: day, payment: paid } = payload;
        const result = await api.updateOrder(orderId, { customerId, items, deliveryDate: day, payment: paid });
        rollsCache.current.clear();
        toast.success(`${orderCustomerText({ name: customer?.name, orderNumber: result.orderNumber || editedOrder?.orderNumber })} updated.${result.measurementsNote ? ` ${result.measurementsNote}` : ''}`);
        navigate(`${basePath}/${encodeURIComponent(orderId)}`);
        return;
      }
      const result = await api.createOrder(payload);
      rollsCache.current.clear();
      const savedLabel = orderCustomerText({ name: customer?.name, orderNumber: result.orderNumber });
      setLastSaved({ _id: result._id, orderNumber: result.orderNumber, label: savedLabel, totalAmount: result.totalAmount });
      resetForm();
      toast.success(`${savedLabel} saved.${result.measurementsNote ? ` ${result.measurementsNote}` : ''}`);
      // Fresh fabric stock for the next order.
      if (fabricsOn) setReloadKey((k) => k + 1);
    } catch (err) {
      // Stock may have changed meanwhile - read the rolls again when picking.
      rollsCache.current.clear();
      const fieldMessages = (err.errors || []).map((e) => e.message);
      const message = err.message && err.message !== 'Validation failed' ? err.message : `The order could not be ${isEdit ? 'updated' : 'saved'}.`;
      setSaveError(fieldMessages.length ? `${message} ${fieldMessages.slice(0, 3).join(' ')}` : message);
      toastErrors({}, message);
    } finally {
      setSaving(false);
    }
  };

  const confirmRemoval = () => {
    const pending = pendingRemoval;
    setPendingRemoval(null);
    if (!pending) return;
    if (pending.kind === 'types') applyTypes(pending.nextIds);
    else if (pending.kind === 'subTypes') applySubTypes(pending.typeId, pending.nextIds);
    else if (pending.kind === 'set') applyRemoveSet(pending.typeId, pending.blockKey, pending.setId);
    else if (pending.kind === 'copy') applyCopySet(pending.typeId, pending.blockKey, pending.targetSetId, pending.sourceSetId);
    else if (pending.kind === 'include') applyInclude(pending.typeId, pending.designKind, false);
  };

  const dialog = (() => {
    if (!pendingRemoval) return { title: '', message: '', confirmLabel: 'Remove', variant: 'danger' };
    if (pendingRemoval.kind === 'copy') {
      return {
        title: 'Replace measurements?',
        message: `The measurements typed in ${pendingRemoval.targetName} will be replaced with those of ${pendingRemoval.sourceName}. Quantity, tags and description stay as they are.`,
        confirmLabel: 'Replace',
        variant: 'warning',
      };
    }
    if (pendingRemoval.kind === 'include') {
      const { label } = DESIGN_KIND_BY_KEY[pendingRemoval.designKind];
      return {
        title: `Hide ${label}?`,
        message: `The ${label.toLowerCase()} tagged on this cloth will be hidden and not counted. Nothing is deleted - tick “Include ${label}” again to bring it back.`,
        confirmLabel: 'Hide',
        variant: 'warning',
      };
    }
    const titles = { types: 'Remove cloth?', subTypes: 'Remove sub type?', set: 'Remove measurement?' };
    return {
      title: titles[pendingRemoval.kind],
      message: `The details entered for ${listNames(pendingRemoval.names)} will be discarded.`,
      confirmLabel: 'Remove',
      variant: 'danger',
    };
  })();

  // --- Render -------------------------------------------------------------
  if (!canCreate) {
    return (
      <AccessState
        variant="denied"
        description={`You do not have permission to ${isEdit ? 'edit orders' : 'take new orders'}. Please contact your administrator.`}
        className="max-w-3xl mx-auto p-6"
      />
    );
  }

  const backToList = canViewList && basePath ? (
    <Button variant="outline" size="sm" onClick={() => navigate(isEdit ? `${basePath}/${encodeURIComponent(orderId)}` : basePath)}>
      {isEdit ? 'Back to order' : 'All orders'}
    </Button>
  ) : null;

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-gray-900">
          {isEdit ? <>Edit order{customer?.name ? ` · ${customer.name}` : ''} <span className="font-mono text-base font-normal text-gray-500">{editedOrder?.orderNumber || ''}</span></> : 'New order'}
          {isEdit && editedOrder?.status === 'I' && <Badge variant="gray" dot>Inactive</Badge>}
        </h1>
        <p className="text-sm text-gray-500">
          {isEdit
            ? `Taken on ${formatZonedDate(editedOrder?.orderDate)} · the order number and date stay as they are. What is already on the order keeps its saved price; anything added takes today's price.`
            : 'Choose the customer and the clothes, then enter the measurements for each.'}
        </p>
      </div>
      {backToList}
    </div>
  );

  if (access.readOnly) {
    return (
      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
        {header}
        <Alert variant="warning" title="Orders is read-only for your account">
          {isEdit ? 'Orders cannot be changed' : 'New orders cannot be taken'} right now. Please contact support to turn Orders on.
        </Alert>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner size="lg" label={isEdit ? 'Loading the order' : 'Loading the order form'} />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
        {header}
        <EmptyState
          title={isEdit ? 'Could not load the order' : 'Could not load the order form'}
          description={loadError || 'Something went wrong. Please try again.'}
          action={<Button onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>}
        />
      </div>
    );
  }

  const { features } = data;
  let totalQuantity = 0;
  const accordionItems = [];
  selectedTypeIds.forEach((typeId, index) => {
    const clothType = typeById.get(typeId);
    const section = sections[typeId];
    const summary = sectionSummaries[typeId];
    if (!clothType || !section || !summary) return;
    totalQuantity += summary.quantity;
    const showSubTypes = subTypesEnabled && clothType.subTypes.length > 0;
    const color = clothColorAt(index);
    accordionItems.push({
      key: typeId,
      className: `border-l-4 ${color.edge}`,
      title: (
        <ClothSectionTitle
          position={index + 1}
          color={color}
          name={clothType.name}
          subTypeCount={showSubTypes ? section.subTypeIds.length : null}
          totalQuantity={summary.quantity}
          subtotalCents={summary.amountCents}
          hasErrors={summary.hasErrors}
        />
      ),
      actions: (
        <Tooltip content={`Remove ${clothType.name}`} portal>
          <Button variant="ghost" size="sm" isIconOnly ariaLabel={`Remove ${clothType.name}`} onClick={() => removeType(typeId)}>
            <DeleteIcon />
          </Button>
        </Tooltip>
      ),
      content: (
        <ClothSection
          position={index + 1}
          color={color}
          clothType={clothType}
          section={section}
          totalQuantity={summary.quantity}
          subtotalCents={summary.amountCents}
          measurementFields={measurementFields}
          subTypesEnabled={subTypesEnabled}
          embroideryAvailable={designsAvailable.embroidery}
          makkhiAvailable={designsAvailable.makkhi}
          designCatalog={designCatalog}
          fabricCatalog={fabricCatalog}
          loadRolls={loadRolls}
          getRollUsage={getRollUsage}
          onFabricsChange={changeFabrics}
          limits={limits}
          onIncludeChange={requestInclude}
          onTagsChange={changeTags}
          onSubTypesChange={requestSubTypes}
          onRemoveSubType={removeSubType}
          onSetValue={changeSetValue}
          onSetField={changeSetField}
          onBlockAmount={changeBlockAmount}
          onAddSet={addSet}
          onRemoveSet={requestRemoveSet}
          onCopySet={requestCopySet}
          renderSetExtra={profilesUi.renderSetExtra}
          reveal={reveal?.[typeId]}
        />
      ),
    });
  });

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4">
      {header}

      {lastSaved && (
        <Alert variant="success" title={`${lastSaved.label} saved`} dismissible onDismiss={() => setLastSaved(null)}>
          Total {formatAmount(Math.round(lastSaved.totalAmount * 100))}. The form is ready for the next order.
          {canGiveWork && lastSaved._id && (
            <div className="mt-2">
              <Button size="sm" variant="success" onClick={() => navigate(`${basePath}/${encodeURIComponent(lastSaved._id)}/work`)}>
                Give its work now
              </Button>
            </div>
          )}
        </Alert>
      )}

      {isManualNumber && !isEdit && (
        <Panel title="Order number" description="Type this order's number (set to manual in Company Settings).">
          <div className="max-w-xs">
            <InputField
              id="order-number"
              name="orderNumber"
              label="Order number"
              required
              autoComplete="off"
              value={orderNumber}
              maxLength={data.limits.orderNumberMaxLength}
              error={showProblems && !orderNumber.trim() ? 'Enter the order number.' : ''}
              onChange={(e) => setOrderNumber(e.target.value.toUpperCase().replace(ORDER_NUMBER_PATTERN, ''))}
            />
          </div>
        </Panel>
      )}

      <Panel title="Customer" description="Search an existing customer, or add a new one.">
        {features.customers.search ? (
          <CustomerPicker
            id="order-customer"
            label=""
            value={customer}
            onChange={setCustomer}
            error={showProblems && !customer ? 'Choose the customer, or add a new one.' : ''}
            searchCustomers={api.searchCustomers}
            createCustomer={api.createCustomer}
            canCreate={features.customers.create}
            config={data.customerConfig}
          />
        ) : (
          <Alert variant="info">The Customers module is not available for your account, so a customer cannot be chosen.</Alert>
        )}
      </Panel>

      <Panel title="Delivery date" description="When the customer will collect the order (optional). Shown on the dashboard when it is close.">
        <div className="max-w-xs">
          <DatePicker
            label="Delivery date"
            value={deliveryDate || undefined}
            minDate={isEdit && editedOrder?.orderDate ? dayToDate(toDateInputValue(editedOrder.orderDate)) : startOfToday()}
            clearable
            onChange={(date) => setDeliveryDate(date || null)}
          />
        </div>
      </Panel>

      <Panel title="Clothes" description="Select every cloth to stitch - a section opens below for each one.">
        {!features.clothTypes ? (
          <Alert variant="info">The Types of Clothes module is not available for your account.</Alert>
        ) : clothTypes.length === 0 ? (
          <Alert variant="warning">There are no active types of clothes yet. Add them in Types of Clothes first.</Alert>
        ) : (
          <Dropdown
            id="order-clothes"
            multiple
            searchable
            clearable
            options={clothOptions}
            value={selectedTypeIds}
            onChange={(ids) => requestTypes(ids)}
            error={showProblems && selectedTypeIds.length === 0 ? 'Select at least one cloth.' : ''}
            placeholder="Select clothes"
          />
        )}
        {features.clothTypes && !features.measurements && (
          <p className="mt-3 text-sm text-gray-500">Measurement Master is not available for your account, so no measurement fields are shown.</p>
        )}
        {fabricsOn && fabricCatalog.items.length === 0 && (
          <Alert variant="warning" className="mt-3">There are no active fabrics in Fabric Master yet - only the customer&apos;s own fabric can be chosen.</Alert>
        )}
      </Panel>

      {accordionItems.length > 0 && (
        <div className="space-y-4">
          <Accordion
            id="order-clothes-list"
            items={accordionItems}
            openKeys={openTypeIds}
            onChange={setOpenTypeIds}
            allowMultiple
            variant="separated"
            itemClassName="bg-white shadow-sm"
            panelClassName="border-t border-gray-100 p-4 sm:p-5"
          />

          <Panel title="Payment" description="Advance and payment method - both optional, and can be changed later from Edit.">
            <PaymentFields
              value={payment}
              onChange={(patch) => setPayment((prev) => ({ ...prev, ...patch }))}
              totalCents={grandTotalCents}
              summary={paymentFigures}
              sanitizeAdvance={(text) => sanitizeAmount(text, limits)}
            />
          </Panel>

          <div className="flex flex-col gap-2 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span><span className="font-semibold text-gray-900">{accordionItems.length}</span> cloth{accordionItems.length === 1 ? '' : 'es'}</span>
              <span>Total quantity <span className="font-semibold text-gray-900 tabular-nums">{totalQuantity}</span></span>
              <span>Grand total <span className="font-semibold text-blue-700 tabular-nums">{formatAmount(grandTotalCents)}</span></span>
            </span>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <span className="text-gray-500">{customer ? `For ${customer.name || `Bill ${customer.billNumber}`}` : 'No customer chosen yet'}</span>
              <Button onClick={() => handleSave()} loading={saving} loadingText="Saving…">{isEdit ? 'Save changes' : 'Save order'}</Button>
            </div>
          </div>
          {problems.length > 0 && (
            <Alert
              variant="error"
              title={problems.length === 1 ? '1 thing to fix before saving' : `${problems.length} things to fix before saving`}
            >
              <p className="mb-2 text-sm">Tap a line to go straight to it.</p>
              <ol className="list-decimal space-y-1.5 pl-5 text-sm">
                {problems.slice(0, PROBLEMS_SHOWN_MAX).map((problem) => (
                  <li key={problem.key} className="break-words">
                    <button
                      type="button"
                      onClick={() => goToProblem(problem)}
                      className="text-left underline-offset-2 hover:underline focus:outline-none focus-visible:underline"
                    >
                      <span className="font-semibold">{problem.where}</span>
                      <span aria-hidden="true"> – </span>
                      {problem.message}
                    </button>
                  </li>
                ))}
              </ol>
              {problems.length > PROBLEMS_SHOWN_MAX && (
                <p className="mt-2 text-sm">…and {problems.length - PROBLEMS_SHOWN_MAX} more. Fix these first.</p>
              )}
            </Alert>
          )}
          {saveError && (
            <Alert variant="error" title={isEdit ? 'The changes were not saved' : 'The order was not saved'} dismissible onDismiss={() => setSaveError('')}>
              {saveError}
            </Alert>
          )}
        </div>
      )}

      {profilesUi.dialogs}

      <ConfirmDialog
        isOpen={!!pendingRemoval}
        title={dialog.title}
        message={dialog.message}
        confirmLabel={dialog.confirmLabel}
        variant={dialog.variant}
        onConfirm={confirmRemoval}
        onCancel={() => setPendingRemoval(null)}
      />
    </div>
  );
};

export default CreateOrderPage;
