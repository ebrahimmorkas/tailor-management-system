import { useEffect, useRef, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';
import OrderedListInput, { createOrderedListItem } from '../../../../components/common/OrderedListInput';
import Spinner from '../../../../components/common/Spinner/Spinner';
import CheckboxGroup from '../../../../components/common/CheckboxGroup';
import { useErrorToast } from '../../../../components/common/Toast';
import {
  sanitizePriceInput,
  priceError,
  priceTextToCents,
  priceTextToNumber,
  priceToCents,
  formatPrice,
} from '../../../../utils/price';

export const CLOTH_NAME_MAX_LENGTH = 100;
const TYPE_SEARCH_DEBOUNCE_MS = 300;

const LABELS = {
  type: { title: 'type', field: 'Type name', placeholder: 'e.g. Kurta' },
  subType: { title: 'sub type', field: 'Sub type name', placeholder: 'e.g. Kurta1' },
};

// The price box on every sub type row of a type's form.
const SUB_TYPE_PRICE_FIELD = Object.freeze({
  key: 'price',
  label: 'Price',
  placeholder: 'Price',
  inputMode: 'decimal',
  required: true,
  sanitize: (text) => sanitizePriceInput(text),
});

// Same price in cents (a missing saved price never equals a typed one).
const samePrice = (text, saved) => {
  const typed = priceTextToCents(text);
  const stored = priceToCents(saved);
  return typed === stored || (typed === null && stored === null && !String(text).trim());
};

/**
 * Add / edit a type or a sub type: name, price for one piece + precedence
 * (precedence). A sub type's price is required; a type's is optional (its
 * sub types usually carry the prices). Editing a sub type can also move it
 * to another type (it then goes last there, so the precedence field is
 * disabled). The backend validates everything again.
 *
 * @param {'type'|'subType'} props.kind
 * @param {Object|null} props.item - the one being edited ({ _id, name, price, precedence, typeId? }), or null to add
 * @param {number} props.total - rows in its list now (for the precedence hint)
 * @param {{ _id: string, name: string }} [props.parentType] - sub types: the type it is in now
 * @param {(search: string) => Promise<Array<{ value: string, label: string }>>} [props.loadTypeOptions] - sub type edit: types to move it to
 * @param {(values: { name: string, price: number|null, precedence: string, typeId?: string }) => Promise<{ success: boolean, message?: string }>} props.onSubmit
 * @param {boolean} [props.canSetPrecedence] - false = no precedence field (the user may not reorder;
 *   a new record goes last, an edited one keeps its place)
 * @param {Function} props.onClose
 * @param {Object} [props.subTypes] - types only: edit the type's sub types in the same form
 * @param {boolean} props.subTypes.canWrite - false = shown read-only
 * @param {number|null} props.subTypes.limit - most sub types per type (null = no limit)
 * @param {() => Promise<Array<{ _id: string, name: string, price: number|null, status: string }>>} [props.subTypes.load] -
 *   edit: the type's current sub types, in order
 *   The form then also sends `subTypes`: create - [{ name, price }], in order; edit - the whole
 *   list [{ id?, name, price }] (only when it changed; a removed one is deleted).
 * @param {Object} [props.works] - types only: pick the works this cloth needs
 * @param {() => Promise<Array<{ _id: string, name: string, status: string }>>} props.works.load - the vendor's works
 *   The form then also sends `skippedWorkIds` - the works left unticked (edit: only when changed).
 */
const ClothFormModal = ({ kind, item, total, parentType, loadTypeOptions, canSetPrecedence = true, subTypes: subTypesConfig, works: worksConfig, onSubmit, onClose }) => {
  const isEdit = !!item;
  const labels = LABELS[kind];
  const canChangeType = kind === 'subType' && isEdit && !!loadTypeOptions;

  const [name, setName] = useState(item?.name || '');
  const [price, setPrice] = useState(() => formatPrice(item?.price));
  const priceRequired = kind === 'subType';
  const [precedence, setPrecedence] = useState(item ? String(item.precedence) : '');
  const [typeId, setTypeId] = useState(parentType?._id || '');
  const [typeOptions, setTypeOptions] = useState(parentType ? [{ value: parentType._id, label: parentType.name }] : []);
  const [errors, setErrors] = useState({});
  const toastErrors = useErrorToast();
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const searchTimer = useRef(null);

  const isMovingType = canChangeType && typeId && typeId !== parentType?._id;

  // Sub types typed in the type's own form (types only).
  const hasSubTypes = kind === 'type' && !!subTypesConfig;
  const [subTypeItems, setSubTypeItems] = useState([]);
  const [originalSubTypes, setOriginalSubTypes] = useState([]);
  const [subTypesLoading, setSubTypesLoading] = useState(hasSubTypes && isEdit && !!subTypesConfig?.load);
  const [subTypesLoadError, setSubTypesLoadError] = useState('');

  // Works this cloth goes through (types only): every work is ticked unless the
  // type already skips it. Unticked = skipped.
  const hasWorks = kind === 'type' && !!worksConfig?.load;
  const [worksState, setWorksState] = useState({ status: hasWorks ? 'loading' : 'idle', list: [], error: '' });
  const [neededWorkIds, setNeededWorkIds] = useState([]);
  const savedSkipped = item?.skippedWorkIds || [];

  useEffect(() => {
    if (!hasWorks) return undefined;
    let active = true;
    worksConfig.load()
      .then((list) => {
        if (!active) return;
        const skipped = new Set(savedSkipped);
        setWorksState({ status: 'ready', list, error: '' });
        setNeededWorkIds(list.filter((work) => !skipped.has(work._id)).map((work) => work._id));
      })
      .catch((err) => {
        if (active) setWorksState({ status: 'error', list: [], error: err.message || 'Could not load the works.' });
      });
    return () => { active = false; };
    // Load once when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const worksReady = worksState.status === 'ready';
  const neededSet = new Set(neededWorkIds);
  const skippedWorkIds = worksState.list.filter((work) => !neededSet.has(work._id)).map((work) => work._id);
  // Only works still in Work Master count - a deleted one drops out on save.
  const knownSaved = savedSkipped.filter((workId) => worksState.list.some((work) => work._id === workId));
  const skippedChanged = worksReady && (skippedWorkIds.length !== knownSaved.length
    || skippedWorkIds.some((workId) => !knownSaved.includes(workId))
    || knownSaved.length !== savedSkipped.length);
  const workOptions = worksState.list.map((work) => ({
    value: work._id,
    label: work.name,
    description: work.status === 'A' ? '' : 'Inactive',
  }));

  useEffect(() => {
    if (!hasSubTypes || !isEdit || !subTypesConfig.load) return undefined;
    let active = true;
    subTypesConfig.load()
      .then((list) => {
        if (!active) return;
        setOriginalSubTypes(list);
        setSubTypeItems(list.map((subType) => createOrderedListItem(subType.name, {
          subTypeId: subType._id,
          price: formatPrice(subType.price),
        })));
      })
      .catch((err) => {
        if (active) setSubTypesLoadError(err.message || 'Could not load the sub types.');
      })
      .finally(() => {
        if (active) setSubTypesLoading(false);
      });
    return () => { active = false; };
    // Load once when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cleanName = (value) => value.replace(/\s+/g, ' ').trim();
  // Rows left fully empty (no name, no price) are ignored.
  const typedSubTypes = subTypeItems
    .map((row) => ({ id: row.subTypeId, name: cleanName(row.value), price: (row.price || '').trim() }))
    .filter((row) => row.name);
  const subTypesChanged = typedSubTypes.length !== originalSubTypes.length
    || typedSubTypes.some((row, index) => {
      const original = originalSubTypes[index];
      return row.id !== original?._id || row.name !== original?.name || !samePrice(row.price, original?.price);
    });
  const subTypesEditable = hasSubTypes && subTypesConfig.canWrite && !subTypesLoading && !subTypesLoadError;

  // Types to move a sub type to: the first page now, then server-side search.
  const fetchTypeOptions = (search) => {
    loadTypeOptions(search)
      .then((options) => {
        const current = parentType ? [{ value: parentType._id, label: parentType.name }] : [];
        const merged = [...current, ...options.filter((o) => o.value !== parentType?._id)];
        setTypeOptions(merged);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (canChangeType) fetchTypeOptions('');
    return () => clearTimeout(searchTimer.current);
    // Load once when the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleTypeSearch = (text) => {
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => fetchTypeOptions(text.trim()), TYPE_SEARCH_DEBOUNCE_MS);
  };

  const clearError = (key) => {
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
    if (formError) setFormError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = name.replace(/\s+/g, ' ').trim();
    const nextErrors = {};
    if (!trimmed) nextErrors.name = `${labels.field} is required.`;
    else if (trimmed.length > CLOTH_NAME_MAX_LENGTH) nextErrors.name = `${labels.field} must be at most ${CLOTH_NAME_MAX_LENGTH} characters long.`;
    const ownPriceError = priceError(price, { required: priceRequired });
    if (ownPriceError) nextErrors.price = ownPriceError;
    if (!isMovingType) {
      const precedenceProblem = precedenceError(precedence);
      if (precedenceProblem) nextErrors.precedence = precedenceProblem;
      else if (isEdit && precedence === '') nextErrors.precedence = 'Precedence is required.';
    }
    if (subTypesEditable) {
      const seen = new Map();
      const rowErrors = {};
      const rowPriceErrors = {};
      subTypeItems.forEach((row, index) => {
        const value = cleanName(row.value);
        const rowPrice = (row.price || '').trim();
        if (!value) {
          // A price typed without a name is a half-filled row.
          if (rowPrice) rowErrors[index] = 'Enter the sub type name, or clear this row.';
          return;
        }
        if (value.length > CLOTH_NAME_MAX_LENGTH) rowErrors[index] = `At most ${CLOTH_NAME_MAX_LENGTH} characters.`;
        const key = value.toLowerCase();
        if (seen.has(key)) rowErrors[index] = `"${value}" is already in the list.`;
        else seen.set(key, index);
        const rowPriceError = priceError(rowPrice, { required: true });
        if (rowPriceError) rowPriceErrors[index] = rowPriceError;
      });
      if (Object.keys(rowErrors).length) nextErrors.subTypeRows = rowErrors;
      if (Object.keys(rowPriceErrors).length) nextErrors.subTypePrices = rowPriceErrors;
      const limit = subTypesConfig.limit;
      if (limit !== null && limit !== undefined && typedSubTypes.length > limit) {
        nextErrors.subTypes = `A type can have at most ${limit} sub type(s).`;
      }
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      toastErrors(nextErrors);
      return;
    }

    const sendSubTypes = subTypesEditable && subTypesChanged;
    const unchangedPrecedence = isEdit && Number(precedence) === item.precedence;
    const unchangedPrice = isEdit && samePrice(price, item.price);
    // Edit: only sent when changed; create: whenever the works loaded.
    const sendSkipped = worksReady && (!isEdit || skippedChanged);
    if (isEdit && trimmed === item.name && unchangedPrice && unchangedPrecedence && !isMovingType && !sendSubTypes && !sendSkipped) {
      onClose();
      return;
    }

    setSaving(true);
    const subTypesToSend = typedSubTypes.map((row) => ({
      ...(isEdit && row.id ? { id: row.id } : {}),
      name: row.name,
      price: priceTextToNumber(row.price),
    }));
    const result = await onSubmit({
      name: trimmed,
      price: priceTextToNumber(price),
      // Edit: only send a changed precedence (missing = keep its place).
      precedence: isMovingType || unchangedPrecedence ? '' : precedence,
      typeId: isMovingType ? typeId : undefined,
      ...(sendSubTypes ? { subTypes: subTypesToSend } : {}),
      ...(sendSkipped ? { skippedWorkIds } : {}),
    });
    setSaving(false);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      setErrors(result.fieldErrors || {});
      setFormError(result.message || `Could not save the ${labels.title}.`);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={`${isEdit ? 'Edit' : 'Add'} ${labels.title}${kind === 'subType' && !isEdit && parentType ? ` to ${parentType.name}` : ''}`}
      size={hasSubTypes || hasWorks ? 'md' : 'sm'}
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="cloth-form" loading={saving} loadingText="Saving…" disabled={subTypesLoading || worksState.status === 'loading'}>
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="cloth-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{formError}</p>}

        <InputField
          label={labels.field}
          name="name"
          id="cloth-name"
          placeholder={labels.placeholder}
          value={name}
          maxLength={CLOTH_NAME_MAX_LENGTH}
          required
          autoFocus
          autoComplete="off"
          error={errors.name}
          onChange={(e) => {
            setName(e.target.value);
            clearError('name');
          }}
        />

        <div>
          <InputField
            label={priceRequired ? 'Price for one piece' : 'Price for one piece (optional)'}
            name="price"
            id="cloth-price"
            placeholder={priceRequired ? 'e.g. 450' : 'e.g. 450 - leave blank if sub types have prices'}
            value={price}
            inputMode="decimal"
            required={priceRequired}
            autoComplete="off"
            error={errors.price}
            onChange={(e) => {
              setPrice(sanitizePriceInput(e.target.value));
              clearError('price');
            }}
          />
          {!errors.price && (
            <p className="mt-1 text-xs text-gray-500">
              {priceRequired
                ? 'The starting amount for one piece when this sub type is ordered. It can still be changed on each order.'
                : typedSubTypes.length > 0
                  ? 'This type has sub types, so their prices are used on orders. This price is used only when it is ordered without a sub type.'
                  : 'The starting amount for one piece on orders. Leave blank to type the amount on each order.'}
            </p>
          )}
        </div>

        {canChangeType && (
          <Dropdown
            label="Type"
            options={typeOptions}
            value={typeId}
            searchable
            onSearchChange={handleTypeSearch}
            onChange={(value) => {
              setTypeId(value || parentType._id);
              clearError('typeId');
            }}
            error={errors.typeId}
            helperText={isMovingType ? 'It will be placed last in the new type.' : 'Pick another type to move it there.'}
          />
        )}

        {canSetPrecedence && (
          <PrecedenceInput
            id="cloth-precedence"
            value={isMovingType ? '' : precedence}
            isEdit={isEdit}
            total={total}
            disabled={isMovingType}
            hint={isMovingType ? 'Placed last in the new type.' : undefined}
            error={errors.precedence}
            onChange={(value) => {
              setPrecedence(value);
              clearError('precedence');
            }}
          />
        )}

        {hasWorks && (
          <section className="border-t border-gray-100 pt-4">
            {worksState.status === 'loading' ? (
              <div className="flex items-center gap-2 text-sm text-gray-500"><Spinner size="sm" /> Loading works…</div>
            ) : worksState.status === 'error' ? (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {worksState.error} The works needed are left as they are; you can still save the {labels.title}.
              </p>
            ) : (
              <CheckboxGroup
                id="cloth-works"
                label="Works needed"
                summary={workOptions.length ? `${neededWorkIds.length} of ${workOptions.length} needed` : ''}
                helperText={workOptions.length
                  ? 'Untick the works this cloth never needs (e.g. an Izar needs no Embroidery). They are left out of its steps on new orders and cannot be given for it.'
                  : ''}
                options={workOptions}
                value={neededWorkIds}
                onChange={(next) => {
                  setNeededWorkIds(next);
                  clearError('skippedWorkIds');
                }}
                error={errors.skippedWorkIds}
                emptyText="No works are created yet. Save this cloth now - once works are added in Work Master, come back here to untick the ones it does not need."
              />
            )}
          </section>
        )}

        {hasSubTypes && (
          <section className="border-t border-gray-100 pt-4">
            {subTypesLoading ? (
              <div className="flex items-center gap-2 text-sm text-gray-500"><Spinner size="sm" /> Loading sub types…</div>
            ) : subTypesLoadError ? (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {subTypesLoadError} The sub types are left as they are; you can still save the type.
              </p>
            ) : (
              <OrderedListInput
                id="cloth-sub-types"
                label="Sub types"
                helperText={subTypesConfig.canWrite
                  ? `Optional. ${isEdit ? 'Rename, change the price, add, remove (deletes it) or reorder.' : 'Add the sub types of this type now (e.g. Kurta1, Kurta2).'} Each sub type needs its price for one piece.`
                  : 'Sub types are read-only for your account.'}
                items={subTypeItems}
                onChange={(next) => {
                  setSubTypeItems(next);
                  clearError('subTypes');
                  clearError('subTypeRows');
                  clearError('subTypePrices');
                }}
                extraField={SUB_TYPE_PRICE_FIELD}
                extraErrors={errors.subTypePrices || {}}
                maxItems={subTypesConfig.limit ?? undefined}
                maxLength={CLOTH_NAME_MAX_LENGTH}
                itemNoun="sub type"
                placeholder="e.g. Kurta1"
                itemErrors={errors.subTypeRows || {}}
                error={errors.subTypes}
                disabled={!subTypesConfig.canWrite}
              />
            )}
          </section>
        )}
      </form>
    </Modal>
  );
};

export default ClothFormModal;
