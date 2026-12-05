import { memo, useCallback, useMemo, useState } from 'react';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import Button from '../../../../components/common/Buttons/Button';
import Tooltip from '../../../../components/common/Tooltip/Tooltip';
import Badge from '../../../../components/common/Badge/Badge';
import Accordion from '../../../../components/common/Accordion/Accordion';
import FieldGrid from '../../../../components/common/FieldGrid';
import ReadOnlyField from '../../../../components/common/ReadOnlyField';
import { DeleteIcon } from '../../../../components/common/tables/actionIcons';
import {
  BASE_BLOCK,
  createSet,
  blockTotals,
  setTotals,
  setHasErrors,
  formatAmount,
  validateSet,
} from '../orderForm';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const setLabel = (index) => `Measurement ${index + 1}`;
const summaryLine = (parts) => parts.filter(Boolean).join(' · ');
const filledCount = (fields, values) => fields.reduce((count, field) => count + (values[field.key]?.trim() ? 1 : 0), 0);

const PlusIcon = () => (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
  </svg>
);

/**
 * The accordion header of one cloth: its place, name and a one-line summary
 * (sub types, total quantity, subtotal) so a closed cloth can still be read.
 */
export const ClothSectionTitle = ({ position, name, subTypeCount, totalQuantity, subtotalCents, hasErrors }) => (
  <span className="flex min-w-0 items-center gap-3">
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white">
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

// The header of one measurement set: "Measurement 2 · Qty 1 · Amount 500 · 4/10 filled".
const SetTitle = ({ index, set, fields, hasErrors }) => {
  const { quantity, amountCents } = setTotals(set);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-semibold text-gray-900">{setLabel(index)}</span>
        {hasErrors && <Badge variant="red" size="sm">Check</Badge>}
      </span>
      <span className="truncate text-xs font-normal text-gray-500">
        {summaryLine([
          `Qty ${quantity}`,
          `Amount ${formatAmount(amountCents)}`,
          fields.length ? `${filledCount(fields, set.values)}/${fields.length} filled` : null,
        ])}
      </span>
    </span>
  );
};

// One measurement set: its quantity, price for one piece, every measurement
// and a description, plus "copy measurements from" another set. Memoised with
// stable handlers, so typing re-renders only the set being typed in.
const MeasurementSet = memo(({
  typeId,
  blockKey,
  set,
  setIds,
  fields,
  limits,
  onSetValue,
  onSetField,
  onCopy,
  idPrefix,
}) => {
  const setId = set.id;
  const handleMeasurement = useCallback(
    (measurementId, value) => onSetValue(typeId, blockKey, setId, measurementId, value),
    [onSetValue, typeId, blockKey, setId]
  );
  const errors = useMemo(() => validateSet(set, limits), [set, limits]);
  const { quantity, amountCents } = setTotals(set);
  const copyOptions = useMemo(
    () => setIds.flatMap((id, index) => (id === setId ? [] : [{ value: id, label: setLabel(index) }])),
    [setIds, setId]
  );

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
        <InputField
          id={`${idPrefix}-price`}
          name={`${idPrefix}-price`}
          label="Price for one piece"
          inputMode="decimal"
          autoComplete="off"
          placeholder="Optional"
          value={set.price}
          onChange={(e) => onSetField(typeId, blockKey, setId, 'price', e.target.value)}
          error={errors.price || ''}
          className="w-full min-w-0"
        />
        <ReadOnlyField
          id={`${idPrefix}-amount`}
          label="Amount"
          value={formatAmount(amountCents)}
          hint={set.price.trim() ? `${quantity} × ${set.price.trim()}` : 'Quantity × price for one piece'}
          className="col-span-2 md:col-span-1"
        />
      </div>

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
    </div>
  );
});
MeasurementSet.displayName = 'MeasurementSet';

// One sub type of the cloth (or the cloth itself when it has no sub types):
// its measurement sets as an accordion (several open at once, the first and
// any newly added one open) and "Add another measurement".
const OrderItemBlock = memo(({
  typeId,
  blockKey,
  title,
  block,
  fields,
  limits,
  onSetValue,
  onSetField,
  onAddSet,
  onRemoveSet,
  onCopySet,
  onRemove,
  idPrefix,
}) => {
  const [openSetIds, setOpenSetIds] = useState(() => [block.sets[0]?.id].filter(Boolean));
  const isSubType = !!title;
  const { quantity, amountCents } = blockTotals(block);
  const canAdd = block.sets.length < limits.measurementSetsMax;
  const canRemoveSet = block.sets.length > 1;

  // Ids only change when a set is added or removed - not while typing - so
  // every set's "copy from" list stays memoised.
  const setIdsKey = block.sets.map((set) => set.id).join('|');
  const setIds = useMemo(() => (setIdsKey ? setIdsKey.split('|') : []), [setIdsKey]);

  const handleAdd = () => {
    const set = createSet();
    onAddSet(typeId, blockKey, set);
    setOpenSetIds((prev) => [...prev, set.id]);
  };

  const items = block.sets.map((set, index) => ({
    key: set.id,
    title: <SetTitle index={index} set={set} fields={fields} hasErrors={setHasErrors(set, limits)} />,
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
        set={set}
        setIds={setIds}
        fields={fields}
        limits={limits}
        onSetValue={onSetValue}
        onSetField={onSetField}
        onCopy={onCopySet}
        idPrefix={`${idPrefix}-${set.id}`}
      />
    ),
  }));

  return (
    <div className={isSubType ? 'space-y-3 rounded-lg border border-gray-200 bg-gray-50/60 p-3 sm:p-4' : 'space-y-3'}>
      {isSubType && (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h4 className="truncate text-sm font-semibold text-gray-900">{title}</h4>
              <p className="truncate text-xs text-gray-500">
                {summaryLine([plural(block.sets.length, 'measurement'), `Qty ${quantity}`, `Amount ${formatAmount(amountCents)}`])}
              </p>
            </div>
            {onRemove && (
              <Tooltip content={`Remove ${title}`} portal>
                <Button variant="ghost" size="xs" isIconOnly ariaLabel={`Remove ${title}`} onClick={() => onRemove(typeId, blockKey)}>
                  <DeleteIcon />
                </Button>
              </Tooltip>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <ReadOnlyField id={`${idPrefix}-quantity`} label="Quantity" value={quantity} hint="Sum of the measurements" />
            <ReadOnlyField id={`${idPrefix}-amount`} label="Amount" value={formatAmount(amountCents)} hint="Sum of the measurements" />
          </div>
        </>
      )}

      <Accordion
        id={`${idPrefix}-sets`}
        items={items}
        openKeys={openSetIds}
        onChange={setOpenSetIds}
        allowMultiple
        variant="separated"
        itemClassName="bg-white"
        panelClassName="border-t border-gray-100 p-3 sm:p-4"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" leftIcon={<PlusIcon />} onClick={handleAdd} disabled={!canAdd}>
          Add another measurement
        </Button>
        {!canAdd && (
          <span className="text-xs text-gray-500">Up to {limits.measurementSetsMax} measurements per {isSubType ? 'sub type' : 'cloth'}.</span>
        )}
      </div>
    </div>
  );
});
OrderItemBlock.displayName = 'OrderItemBlock';

/**
 * The body of one selected cloth (its accordion panel): the sub type picker
 * (when it has sub types and they are on), the read-only total quantity and
 * subtotal, and a block per selected sub type - or one block for the cloth -
 * each holding one or more measurement sets.
 *
 * @param {Object} props
 * @param {number} props.position - 1-based place on the screen
 * @param {{ _id, name, subTypes: Array<{ _id, name }> }} props.clothType
 * @param {{ subTypeIds: string[], blocks: Object }} props.section
 * @param {number} props.totalQuantity - sum of every set's quantity
 * @param {number} props.subtotalCents - sum of every set's quantity x price
 * @param {Array<{ key, label, placeholder }>} props.measurementFields
 * @param {boolean} props.subTypesEnabled
 * @param {Object} props.limits - from get-order-form-data
 * @param {Function} props.onSubTypesChange - (typeId, subTypeIds) => void
 * @param {Function} props.onRemoveSubType - (typeId, subTypeId) => void
 * @param {Function} props.onSetValue - (typeId, blockKey, setId, measurementId, value) => void
 * @param {Function} props.onSetField - (typeId, blockKey, setId, 'quantity'|'price'|'description', value) => void
 * @param {Function} props.onAddSet - (typeId, blockKey, set) => void
 * @param {Function} props.onRemoveSet - (typeId, blockKey, setId, label) => void
 * @param {Function} props.onCopySet - (typeId, blockKey, targetSetId, sourceSetId) => void
 */
const ClothSection = ({
  position,
  clothType,
  section,
  totalQuantity,
  subtotalCents,
  measurementFields,
  subTypesEnabled,
  limits,
  onSubTypesChange,
  onRemoveSubType,
  onSetValue,
  onSetField,
  onAddSet,
  onRemoveSet,
  onCopySet,
}) => {
  const typeId = clothType._id;
  const showSubTypes = subTypesEnabled && clothType.subTypes.length > 0;
  const subTypeOptions = useMemo(
    () => clothType.subTypes.map((subType) => ({ value: subType._id, label: subType.name })),
    [clothType.subTypes]
  );
  const subTypeNames = useMemo(
    () => new Map(clothType.subTypes.map((subType) => [subType._id, subType.name])),
    [clothType.subTypes]
  );
  const idPrefix = `order-${position}`;

  const blocks = showSubTypes
    ? section.subTypeIds.map((subTypeId) => ({ key: subTypeId, title: subTypeNames.get(subTypeId) || 'Sub type' }))
    : [{ key: BASE_BLOCK, title: '' }];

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
              onChange={(ids) => onSubTypesChange(typeId, ids)}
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
          hint="Quantity × price for one piece"
          emphasis
        />
      </div>

      {blocks.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-500">
          Select a sub type to enter its quantity, price and measurements.
        </p>
      ) : (
        <div className="space-y-3">
          {blocks.map((block) => {
            const blockState = section.blocks[block.key];
            if (!blockState) return null;
            return (
              <OrderItemBlock
                key={block.key}
                typeId={typeId}
                blockKey={block.key}
                title={block.title}
                block={blockState}
                fields={measurementFields}
                limits={limits}
                onSetValue={onSetValue}
                onSetField={onSetField}
                onAddSet={onAddSet}
                onRemoveSet={onRemoveSet}
                onCopySet={onCopySet}
                onRemove={showSubTypes ? onRemoveSubType : null}
                idPrefix={`${idPrefix}-${block.key}`}
              />
            );
          })}
        </div>
      )}
    </div>
  );
};

export default memo(ClothSection);
