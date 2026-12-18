import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import Button from '../../../../components/common/Buttons/Button';
import Tooltip from '../../../../components/common/Tooltip/Tooltip';
import Badge from '../../../../components/common/Badge/Badge';
import Alert from '../../../../components/common/Alert/Alert';
import Checkbox from '../../../../components/common/Checkbox/Checkbox';
import Accordion from '../../../../components/common/Accordion/Accordion';
import FieldGrid from '../../../../components/common/FieldGrid';
import ReadOnlyField from '../../../../components/common/ReadOnlyField';
import QuantityPickerModal from '../../../../components/common/QuantityPickerModal';
import { DeleteIcon } from '../../../../components/common/tables/actionIcons';
import { MEASUREMENT_COLOR, PART_COLORS } from '../orderColors';
import SetFabrics from './SetFabrics';
import { EMBROIDERY_TYPE_OPTIONS, embroideryTypeLabel, nameWithType } from '../../embroideryMaster/constants/embroideryType';
import { formatPrice } from '../../../../utils/price';
import {
  BASE_BLOCK,
  DESIGN_KINDS,
  createSet,
  blockSummary,
  blockUnitCents,
  setQuantity,
  setHasErrors,
  blockHasErrors,
  sectionHasTags,
  taggedPieces,
  formatAmount,
  validateSet,
  validateBlockAmount,
} from '../orderForm';

const plural = (count, word, many = `${word}s`) => `${count} ${count === 1 ? word : many}`;
const setLabel = (index) => `Measurement ${index + 1}`;
const summaryLine = (parts) => parts.filter(Boolean).join(' · ');
const filledCount = (fields, values) => fields.reduce((count, field) => count + (values[field.key]?.trim() ? 1 : 0), 0);
const TAG_BADGE = Object.freeze({ embroidery: 'yellow', makkhi: 'green' });
// The line under each design in the picker: its type (embroidery) and price.
const designMeta = (item) => [
  embroideryTypeLabel(item.embroideryType),
  formatPrice(item.price) ? `Price ${formatPrice(item.price)} per piece` : 'No price set',
].filter(Boolean).join(' · ');
const embroideryTypeOf = (item) => item.embroideryType || '';

const PlusIcon = () => (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
  </svg>
);

/**
 * The accordion header of one cloth (a main type): its coloured place number,
 * name and a one-line summary so a closed cloth can still be read.
 */
export const ClothSectionTitle = ({ position, name, color, subTypeCount, totalQuantity, subtotalCents, hasErrors }) => (
  <span className="flex min-w-0 items-center gap-3">
    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white ${color.dot}`}>
      {position}
    </span>
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-base font-semibold text-gray-900">{name}</span>
        {hasErrors && <Badge variant="red" size="sm">Check</Badge>}
      </span>
      <span className="truncate text-xs font-normal text-gray-500">
        {summaryLine([
          subTypeCount === null ? null : plural(subTypeCount, 'sub type'),
          `Qty ${totalQuantity}`,
          `Subtotal ${formatAmount(subtotalCents)}`,
        ])}
      </span>
    </span>
  </span>
);

// The accordion header of one sub type: a coloured "Sub type" label (so it
// never reads as a cloth), its name and summary (summary = blockSummary()).
const SubTypeTitle = ({ name, block, summary, color, hasErrors }) => (
  <span className="flex min-w-0 flex-col">
    <span className="flex min-w-0 items-center gap-2">
      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${color.subPill}`}>Sub type</span>
      <span className="truncate text-sm font-semibold text-gray-900">{name}</span>
      {hasErrors && <Badge variant="red" size="sm">Check</Badge>}
    </span>
    <span className="truncate text-xs font-normal text-gray-500">
      {summaryLine([
        plural(block.sets.length, 'measurement'),
        `Qty ${summary.quantity}`,
        `Amount ${formatAmount(summary.amountCents)}${summary.overridden ? ' (edited)' : ''}`,
      ])}
    </span>
  </span>
);

// The header of one measurement set: a numbered slate square, then
// "Measurement 2 · Qty 1 · 4/10 filled · 1 embroidery".
const SetTitle = ({ index, set, fields, include, hasErrors }) => {
  const quantity = setQuantity(set);
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${MEASUREMENT_COLOR.number}`} aria-hidden="true">
        {index + 1}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-sm font-semibold text-gray-900">{setLabel(index)}</span>
          {hasErrors && <Badge variant="red" size="sm">Check</Badge>}
        </span>
        <span className="truncate text-xs font-normal text-gray-500">
          {summaryLine([
            `Qty ${quantity}`,
            fields.length ? `${filledCount(fields, set.values)}/${fields.length} filled` : null,
            set.fabrics.length ? plural(set.fabrics.length, 'fabric') : null,
            ...DESIGN_KINDS.map(({ kind, field, label, plural: many }) => (
              include[kind] && set[field].length ? plural(set[field].length, label.toLowerCase(), many) : null
            )),
          ])}
        </span>
      </span>
    </span>
  );
};

// The Embroidery or Makkhi tagged on one set: chips ("CODE · Name × 2"),
// "x of y pieces" and the "Add ..." link that opens the picker.
const DesignTags = ({ id, design, tags, catalog, pieces, error, onAdd, onRemoveTag }) => {
  const used = taggedPieces(tags);
  const color = PART_COLORS[design.kind];
  return (
    <div id={id} className={`rounded-lg border border-dashed p-3 ${error ? 'border-red-300' : ''} ${color.panel}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className={`text-sm font-semibold ${color.title}`}>
          {design.label}
          {tags.length > 0 && <span className="font-normal text-gray-500"> · {used} of {pieces} piece{pieces === 1 ? '' : 's'}</span>}
        </p>
        <Button variant="ghost" size="sm" leftIcon={<PlusIcon />} onClick={onAdd}>
          Add {design.label}
        </Button>
      </div>
      {tags.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {tags.map((tag) => {
            const item = catalog.byId.get(tag.id);
            const text = item ? `${item.code} · ${nameWithType(item.name, item.embroideryType)}` : `No longer active`;
            return (
              <Badge
                key={tag.id}
                variant={TAG_BADGE[design.kind]}
                shape="pill"
                onRemove={() => onRemoveTag(tag.id)}
                removeLabel={`Remove ${item?.name || design.label}`}
              >
                {text} × {tag.quantity}
              </Badge>
            );
          })}
        </div>
      ) : (
        <p className="mt-1 text-xs text-gray-500">No {design.label.toLowerCase()} tagged on this measurement.</p>
      )}
      {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
};

// One measurement set: its quantity, every measurement, the Embroidery /
// Makkhi tagged on it (when the cloth includes them, priced from their
// masters into the sub type's amount), a
// description and "copy measurements from" another set. Memoised with stable
// handlers, so typing re-renders only the set being typed in.
const MeasurementSet = memo(({
  typeId,
  blockKey,
  index,
  set,
  setIds,
  fields,
  limits,
  includeEmbroidery,
  includeMakkhi,
  designCatalog,
  fabricCatalog,
  onSetValue,
  onSetField,
  onTagsChange,
  onFabricsChange,
  loadRolls,
  getRollUsage,
  onCopy,
  renderSetExtra,
  idPrefix,
}) => {
  const setId = set.id;
  const [pickerKind, setPickerKind] = useState(null);
  const include = useMemo(() => ({ embroidery: includeEmbroidery, makkhi: includeMakkhi }), [includeEmbroidery, includeMakkhi]);
  const handleMeasurement = useCallback(
    (measurementId, value) => onSetValue(typeId, blockKey, setId, measurementId, value),
    [onSetValue, typeId, blockKey, setId]
  );
  const errors = useMemo(() => validateSet(set, limits, include, fabricCatalog), [set, limits, include, fabricCatalog]);
  const handleFabrics = useCallback(
    (lines) => onFabricsChange(typeId, blockKey, setId, lines),
    [onFabricsChange, typeId, blockKey, setId]
  );
  const quantity = setQuantity(set);
  const copyOptions = useMemo(
    () => setIds.flatMap((id, i) => (id === setId ? [] : [{ value: id, label: setLabel(i) }])),
    [setIds, setId]
  );
  const shownDesigns = DESIGN_KINDS.filter(({ kind }) => include[kind]);
  const picker = pickerKind ? DESIGN_KINDS.find((d) => d.kind === pickerKind) : null;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <InputField
          id={`${idPrefix}-quantity`}
          name={`${idPrefix}-quantity`}
          label="Quantity"
          required
          inputMode="numeric"
          autoComplete="off"
          value={set.quantity}
          maxLength={String(limits.quantityMax).length}
          onChange={(e) => onSetField(typeId, blockKey, setId, 'quantity', e.target.value)}
          error={errors.quantity || ''}
          className="w-full min-w-0"
        />
      </div>

      {renderSetExtra?.(typeId, blockKey, set, index, idPrefix)}

      <div>
        <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-semibold text-gray-800">Measurements</p>
          {copyOptions.length > 0 && fields.length > 0 && (
            <div className="w-full sm:w-64">
              <Dropdown
                id={`${idPrefix}-copy`}
                size="sm"
                options={copyOptions}
                value=""
                onChange={(sourceId) => sourceId && onCopy(typeId, blockKey, setId, sourceId)}
                placeholder="Copy measurements from…"
              />
            </div>
          )}
        </div>
        <FieldGrid
          idPrefix={idPrefix}
          fields={fields}
          values={set.values}
          onChange={handleMeasurement}
          maxLength={limits.measurementValueMaxLength}
          emptyText="No active measurements in Measurement Master."
        />
      </div>

      <SetFabrics
        lines={set.fabrics}
        quantity={quantity}
        errors={errors.fabrics}
        fabricCatalog={fabricCatalog}
        limits={limits}
        onChange={handleFabrics}
        loadRolls={loadRolls}
        getRollUsage={getRollUsage}
        idPrefix={`${idPrefix}-fabrics`}
      />

      {shownDesigns.length > 0 && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {shownDesigns.map((design) => (
            <DesignTags
              key={design.kind}
              id={`${idPrefix}-${design.kind}`}
              design={design}
              tags={set[design.field]}
              catalog={designCatalog[design.kind]}
              pieces={quantity}
              error={errors[design.field]}
              onAdd={() => setPickerKind(design.kind)}
              onRemoveTag={(tagId) => onTagsChange(typeId, blockKey, setId, design.field, set[design.field].filter((t) => t.id !== tagId))}
            />
          ))}
        </div>
      )}

      <div>
        <TextArea
          id={`${idPrefix}-description`}
          name={`${idPrefix}-description`}
          label="Description"
          placeholder="Any notes for this measurement (optional)"
          rows={3}
          value={set.description}
          maxLength={limits.descriptionMaxLength}
          showCharCount
          onChange={(e) => onSetField(typeId, blockKey, setId, 'description', e.target.value)}
        />
        {errors.description && <p className="text-sm text-red-600" role="alert">{errors.description}</p>}
      </div>

      {picker && (
        <QuantityPickerModal
          isOpen
          id={`${idPrefix}-${picker.kind}-picker`}
          title={`${picker.label} for ${setLabel(index)}`}
          description={`Tick each ${picker.label.toLowerCase()} and enter how many of this measurement's ${quantity} piece${quantity === 1 ? '' : 's'} use it. A piece can have only one ${picker.label.toLowerCase()}.`}
          items={designCatalog[picker.kind].items}
          value={set[picker.field]}
          maxTotal={quantity}
          maxItems={limits.designTagsMax}
          quantityMax={limits.quantityMax}
          quantityLabel="Pieces"
          itemNoun={picker.label.toLowerCase()}
          emptyText={`There is no active ${picker.label.toLowerCase()} in ${picker.label} Master yet.`}
          showImages
          getItemMeta={designMeta}
          filterOptions={picker.kind === 'embroidery' ? EMBROIDERY_TYPE_OPTIONS : null}
          getFilterValue={embroideryTypeOf}
          onSave={(picks) => {
            onTagsChange(typeId, blockKey, setId, picker.field, picks);
            setPickerKind(null);
          }}
          onClose={() => setPickerKind(null)}
        />
      )}
    </div>
  );
});
MeasurementSet.displayName = 'MeasurementSet';

// What the amount is made of: "stitching 2 × 450 + designs 300 + fabric 602.50".
const amountBreakdown = (summary, unitCents) => {
  const parts = [unitCents === null ? 'No price for one piece set' : `stitching ${summary.quantity} × ${formatAmount(unitCents)}`];
  if (summary.designCents) parts.push(`designs ${formatAmount(summary.designCents)}`);
  if (summary.fabricCents) parts.push(`fabric ${formatAmount(summary.fabricCents)}`);
  return parts.join(' + ');
};

// The body of one sub type (or of a cloth without sub types): its read-only
// quantity and price for one piece, its amount (calculated, can be typed
// over, with a reset), its measurement sets as an accordion (several open;
// all start closed, a newly added one opens) and "Add another measurement".
const OrderItemBlock = memo(({
  typeId,
  blockKey,
  isSubType,
  block,
  unitCents,
  fields,
  limits,
  includeEmbroidery,
  includeMakkhi,
  designCatalog,
  fabricCatalog,
  onSetValue,
  onSetField,
  onBlockAmount,
  onTagsChange,
  onFabricsChange,
  loadRolls,
  getRollUsage,
  onAddSet,
  onRemoveSet,
  onCopySet,
  renderSetExtra,
  revealSetIds,
  idPrefix,
}) => {
  const [openSetIds, setOpenSetIds] = useState([]);
  // Opened from outside: the sets with a problem the user was sent to.
  useEffect(() => {
    if (!revealSetIds?.length) return;
    const own = block.sets.filter((set) => revealSetIds.includes(set.id)).map((set) => set.id);
    if (own.length) setOpenSetIds((prev) => [...new Set([...prev, ...own])]);
    // Only when a new reveal is asked for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealSetIds]);
  const include = useMemo(() => ({ embroidery: includeEmbroidery, makkhi: includeMakkhi }), [includeEmbroidery, includeMakkhi]);
  const summary = blockSummary(block, unitCents, include, designCatalog, fabricCatalog);
  const amountError = validateBlockAmount(block, limits);
  const noun = isSubType ? 'sub type' : 'cloth';
  const canAdd = block.sets.length < limits.measurementSetsMax;
  const canRemoveSet = block.sets.length > 1;

  // Ids only change when a set is added or removed - not while typing - so
  // every set's "copy from" list stays memoised.
  const setIdsKey = block.sets.map((set) => set.id).join('|');
  const setIds = useMemo(() => (setIdsKey ? setIdsKey.split('|') : []), [setIdsKey]);

  const handleAdd = () => {
    const set = createSet(fabricCatalog.on);
    onAddSet(typeId, blockKey, set);
    setOpenSetIds((prev) => [...prev, set.id]);
  };

  const items = block.sets.map((set, index) => ({
    key: set.id,
    className: `border-l-4 ${MEASUREMENT_COLOR.edge}`,
    title: (
      <SetTitle
        index={index}
        set={set}
        fields={fields}
        include={include}
        hasErrors={setHasErrors(set, limits, include, fabricCatalog)}
      />
    ),
    actions: canRemoveSet ? (
      <Tooltip content={`Remove ${setLabel(index)}`} portal>
        <Button variant="ghost" size="xs" isIconOnly ariaLabel={`Remove ${setLabel(index)}`} onClick={() => onRemoveSet(typeId, blockKey, set.id, setLabel(index))}>
          <DeleteIcon />
        </Button>
      </Tooltip>
    ) : null,
    content: (
      <MeasurementSet
        typeId={typeId}
        blockKey={blockKey}
        index={index}
        set={set}
        setIds={setIds}
        fields={fields}
        limits={limits}
        includeEmbroidery={includeEmbroidery}
        includeMakkhi={includeMakkhi}
        designCatalog={designCatalog}
        fabricCatalog={fabricCatalog}
        onSetValue={onSetValue}
        onSetField={onSetField}
        onTagsChange={onTagsChange}
        onFabricsChange={onFabricsChange}
        loadRolls={loadRolls}
        getRollUsage={getRollUsage}
        onCopy={onCopySet}
        renderSetExtra={renderSetExtra}
        idPrefix={`${idPrefix}-${set.id}`}
      />
    ),
  }));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <ReadOnlyField id={`${idPrefix}-quantity`} label="Quantity" value={summary.quantity} hint="Sum of the measurements" />
        <ReadOnlyField
          id={`${idPrefix}-unit-price`}
          label="Stitching price for one piece"
          value={unitCents === null ? 'Not set' : formatAmount(unitCents)}
          hint={unitCents === null ? 'Set it in Types of Clothes' : 'From Types of Clothes'}
        />
        <div className="col-span-2 min-w-0 md:col-span-1">
          <InputField
            id={`${idPrefix}-amount`}
            name={`${idPrefix}-amount`}
            label={`Amount for this ${noun}`}
            inputMode="decimal"
            autoComplete="off"
            value={block.amount ?? formatAmount(summary.calculatedCents)}
            onChange={(e) => onBlockAmount(typeId, blockKey, e.target.value)}
            error={amountError}
            className="w-full min-w-0 font-semibold tabular-nums"
          />
          {summary.overridden ? (
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-amber-700">
              <span>Edited · calculated {formatAmount(summary.calculatedCents)}</span>
              <button
                type="button"
                onClick={() => onBlockAmount(typeId, blockKey, null)}
                className="rounded font-medium text-blue-600 underline-offset-2 hover:text-blue-800 hover:underline focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                Reset to calculated
              </button>
            </p>
          ) : (
            !amountError && <p className="mt-1 truncate text-xs text-gray-500" title={amountBreakdown(summary, unitCents)}>{amountBreakdown(summary, unitCents)} · you can change it</p>
          )}
        </div>
      </div>

      <Accordion
        id={`${idPrefix}-sets`}
        items={items}
        openKeys={openSetIds}
        onChange={setOpenSetIds}
        allowMultiple
        variant="separated"
        itemClassName={MEASUREMENT_COLOR.card}
        panelClassName="border-t border-gray-100 p-3 sm:p-4"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" leftIcon={<PlusIcon />} onClick={handleAdd} disabled={!canAdd}>
          Add another measurement
        </Button>
        {!canAdd && (
          <span className="text-xs text-gray-500">Up to {limits.measurementSetsMax} measurements per {noun}.</span>
        )}
      </div>
    </div>
  );
});
OrderItemBlock.displayName = 'OrderItemBlock';

/**
 * The body of one selected cloth (its accordion panel): the sub type picker
 * (when it has sub types and they are on), "Include Embroidery / Makkhi",
 * the read-only total quantity and subtotal, and its sub types as a coloured
 * accordion - or, for a cloth without sub types, its measurements directly.
 *
 * @param {Object} props
 * @param {number} props.position - 1-based place on the screen
 * @param {Object} props.color - this cloth's entry of CLOTH_COLORS
 * @param {{ _id, name, price, subTypes: Array<{ _id, name, price }> }} props.clothType
 * @param {{ subTypeIds, includeEmbroidery, includeMakkhi, blocks }} props.section
 * @param {number} props.totalQuantity - sum of every set's quantity
 * @param {number} props.subtotalCents - sum of the sub types' (blocks') amounts
 * @param {Array<{ key, label, placeholder }>} props.measurementFields
 * @param {boolean} props.subTypesEnabled
 * @param {boolean} props.embroideryAvailable - Embroidery Master assigned to the vendor
 * @param {boolean} props.makkhiAvailable - Makkhi Master assigned to the vendor
 * @param {{ embroidery: { items, byId }, makkhi: { items, byId } }} props.designCatalog
 * @param {{ on, stockTracked, items, byId }} props.fabricCatalog - fabrics (orderFabrics.js)
 * @param {Function} props.onFabricsChange - (typeId, blockKey, setId, lines) => void
 * @param {(fabricId) => Promise<Array>} props.loadRolls - a fabric's rolls in stock
 * @param {(lineId) => Map<string, number>} props.getRollUsage - meters other fabric rows take per roll
 * @param {Object} props.limits - from get-order-form-data
 * @param {Function} props.onSubTypesChange - (typeId, subTypeIds) => void
 * @param {Function} props.onRemoveSubType - (typeId, subTypeId) => void
 * @param {Function} props.onIncludeChange - (typeId, 'embroidery'|'makkhi', checked) => void
 * @param {Function} props.onSetValue - (typeId, blockKey, setId, measurementId, value) => void
 * @param {Function} props.onSetField - (typeId, blockKey, setId, 'quantity'|'description', value) => void
 * @param {Function} props.onBlockAmount - (typeId, blockKey, text|null) => void - null = back to the calculated amount
 * @param {Function} props.onTagsChange - (typeId, blockKey, setId, 'embroideries'|'makkhis', tags) => void
 * @param {Function} props.onAddSet - (typeId, blockKey, set) => void
 * @param {Function} props.onRemoveSet - (typeId, blockKey, setId, label) => void
 * @param {Function} props.onCopySet - (typeId, blockKey, targetSetId, sourceSetId) => void
 * @param {(typeId, blockKey, set, index, idPrefix) => React.ReactNode} [props.renderSetExtra] -
 *   extra content at the top of each measurement (keep it stable: useCallback)
 * @param {{ blockKeys: string[], setIds: string[] }} [props.reveal] - sub types and
 *   measurements to open (a new object each time it is asked for)
 */
const ClothSection = ({
  position,
  color,
  clothType,
  section,
  totalQuantity,
  subtotalCents,
  measurementFields,
  subTypesEnabled,
  embroideryAvailable,
  makkhiAvailable,
  designCatalog,
  fabricCatalog,
  limits,
  onSubTypesChange,
  onRemoveSubType,
  onIncludeChange,
  onSetValue,
  onSetField,
  onBlockAmount,
  onTagsChange,
  onFabricsChange,
  loadRolls,
  getRollUsage,
  onAddSet,
  onRemoveSet,
  onCopySet,
  renderSetExtra,
  reveal,
}) => {
  const typeId = clothType._id;
  const showSubTypes = subTypesEnabled && clothType.subTypes.length > 0;
  // Every sub type starts closed - opened by hand.
  const [openSubTypeIds, setOpenSubTypeIds] = useState([]);
  useEffect(() => {
    if (reveal?.blockKeys?.length) setOpenSubTypeIds((prev) => [...new Set([...prev, ...reveal.blockKeys])]);
  }, [reveal]);
  const subTypeOptions = useMemo(
    () => clothType.subTypes.map((subType) => ({ value: subType._id, label: subType.name })),
    [clothType.subTypes]
  );
  const subTypeNames = useMemo(
    () => new Map(clothType.subTypes.map((subType) => [subType._id, subType.name])),
    [clothType.subTypes]
  );
  const idPrefix = `order-${position}`;
  const available = { embroidery: embroideryAvailable, makkhi: makkhiAvailable };
  // Ticked AND the master is assigned (an unassigned master's box is hidden).
  const include = {
    embroidery: !!section.includeEmbroidery && embroideryAvailable,
    makkhi: !!section.includeMakkhi && makkhiAvailable,
  };
  const offeredDesigns = DESIGN_KINDS.filter(({ kind }) => available[kind]);
  const untagged = offeredDesigns.filter(({ kind }) => include[kind] && !sectionHasTags(section, kind));

  // Newly picked sub types start closed too.
  const handleSubTypesChange = (ids) => onSubTypesChange(typeId, ids);

  const blockProps = (blockKey) => ({
    typeId,
    blockKey,
    unitCents: blockUnitCents(clothType, blockKey),
    fields: measurementFields,
    limits,
    includeEmbroidery: include.embroidery,
    includeMakkhi: include.makkhi,
    designCatalog,
    fabricCatalog,
    onSetValue,
    onSetField,
    onBlockAmount,
    onTagsChange,
    onFabricsChange,
    loadRolls,
    getRollUsage,
    onAddSet,
    onRemoveSet,
    onCopySet,
    renderSetExtra,
    revealSetIds: reveal?.setIds,
    idPrefix: `${idPrefix}-${blockKey}`,
  });

  const subTypeItems = showSubTypes
    ? section.subTypeIds.flatMap((subTypeId) => {
      const block = section.blocks[subTypeId];
      if (!block) return [];
      const name = subTypeNames.get(subTypeId) || 'Sub type';
      return [{
        key: subTypeId,
        className: `border-l-4 ${color.subEdge} ${color.subBg}`,
        title: (
          <SubTypeTitle
            name={name}
            block={block}
            summary={blockSummary(block, blockUnitCents(clothType, subTypeId), include, designCatalog, fabricCatalog)}
            color={color}
            hasErrors={blockHasErrors(block, limits, include, fabricCatalog)}
          />
        ),
        actions: (
          <Tooltip content={`Remove ${name}`} portal>
            <Button variant="ghost" size="xs" isIconOnly ariaLabel={`Remove ${name}`} onClick={() => onRemoveSubType(typeId, subTypeId)}>
              <DeleteIcon />
            </Button>
          </Tooltip>
        ),
        content: <OrderItemBlock {...blockProps(subTypeId)} isSubType block={block} />,
      }];
    })
    : [];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {showSubTypes && (
          <div className="col-span-2">
            <Dropdown
              id={`${idPrefix}-sub-types`}
              label="Sub types"
              multiple
              searchable
              options={subTypeOptions}
              value={section.subTypeIds}
              onChange={handleSubTypesChange}
              placeholder="Select sub types"
            />
          </div>
        )}
        <ReadOnlyField
          id={`${idPrefix}-total-quantity`}
          label="Total quantity"
          value={totalQuantity}
          hint={showSubTypes ? 'Sum of the sub types' : 'Sum of the measurements'}
        />
        <ReadOnlyField
          id={`${idPrefix}-subtotal`}
          label="Subtotal"
          value={formatAmount(subtotalCents)}
          hint={showSubTypes ? 'Sum of the sub types\' amounts' : 'The amount below'}
          emphasis
        />
      </div>

      {offeredDesigns.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {offeredDesigns.map(({ kind, label }) => (
              <Checkbox
                key={kind}
                id={`${idPrefix}-include-${kind}`}
                checked={include[kind]}
                onChange={(e) => onIncludeChange(typeId, kind, e.target.checked)}
                label={`Include ${label}`}
              />
            ))}
          </div>
          {untagged.map(({ kind, label }) => (
            <Alert key={kind} variant="warning">
              {label} is included but none is tagged yet. Use “Add {label}” on a measurement below.
            </Alert>
          ))}
        </div>
      )}

      {showSubTypes ? (
        subTypeItems.length === 0 ? (
          <p className="rounded-lg border border-dashed border-amber-300 bg-amber-50/40 px-4 py-6 text-center text-sm text-amber-800">
            Select a sub type to enter its measurements and amount.
          </p>
        ) : (
          <Accordion
            id={`${idPrefix}-sub-types-list`}
            items={subTypeItems}
            openKeys={openSubTypeIds}
            onChange={setOpenSubTypeIds}
            allowMultiple
            variant="separated"
            panelClassName="border-t border-gray-200/70 p-3 sm:p-4"
          />
        )
      ) : (
        section.blocks[BASE_BLOCK] && <OrderItemBlock {...blockProps(BASE_BLOCK)} isSubType={false} block={section.blocks[BASE_BLOCK]} />
      )}
    </div>
  );
};

export default memo(ClothSection);
