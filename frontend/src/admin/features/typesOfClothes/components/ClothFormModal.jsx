import { useEffect, useRef, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';

export const CLOTH_NAME_MAX_LENGTH = 100;
const TYPE_SEARCH_DEBOUNCE_MS = 300;

const LABELS = {
  type: { title: 'type', field: 'Type name', placeholder: 'e.g. Kurta' },
  subType: { title: 'sub type', field: 'Sub type name', placeholder: 'e.g. Kurta1' },
};

/**
 * Add / edit a type or a sub type: name + position (precedence). Editing a
 * sub type can also move it to another type (it then goes last there, so
 * the position field is disabled). The backend validates everything again.
 *
 * @param {'type'|'subType'} props.kind
 * @param {Object|null} props.item - the one being edited ({ _id, name, precedence, typeId? }), or null to add
 * @param {number} props.total - rows in its list now (for the position hint)
 * @param {{ _id: string, name: string }} [props.parentType] - sub types: the type it is in now
 * @param {(search: string) => Promise<Array<{ value: string, label: string }>>} [props.loadTypeOptions] - sub type edit: types to move it to
 * @param {(values: { name: string, precedence: string, typeId?: string }) => Promise<{ success: boolean, message?: string }>} props.onSubmit
 * @param {boolean} [props.canSetPosition] - false = no position field (the user may not reorder;
 *   a new record goes last, an edited one keeps its place)
 * @param {Function} props.onClose
 */
const ClothFormModal = ({ kind, item, total, parentType, loadTypeOptions, canSetPosition = true, onSubmit, onClose }) => {
  const isEdit = !!item;
  const labels = LABELS[kind];
  const canChangeType = kind === 'subType' && isEdit && !!loadTypeOptions;

  const [name, setName] = useState(item?.name || '');
  const [precedence, setPrecedence] = useState(item ? String(item.precedence) : '');
  const [typeId, setTypeId] = useState(parentType?._id || '');
  const [typeOptions, setTypeOptions] = useState(parentType ? [{ value: parentType._id, label: parentType.name }] : []);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const searchTimer = useRef(null);

  const isMovingType = canChangeType && typeId && typeId !== parentType?._id;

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
    if (!isMovingType) {
      const positionError = precedenceError(precedence);
      if (positionError) nextErrors.precedence = positionError;
      else if (isEdit && precedence === '') nextErrors.precedence = 'Position is required.';
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }

    const unchangedPosition = isEdit && Number(precedence) === item.precedence;
    if (isEdit && trimmed === item.name && unchangedPosition && !isMovingType) {
      onClose();
      return;
    }

    setSaving(true);
    const result = await onSubmit({
      name: trimmed,
      // Edit: only send a changed position (missing = keep its place).
      precedence: isMovingType || unchangedPosition ? '' : precedence,
      typeId: isMovingType ? typeId : undefined,
    });
    setSaving(false);
    if (!result.success) {
      setErrors(result.fieldErrors || {});
      setFormError(result.message || `Could not save the ${labels.title}.`);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={`${isEdit ? 'Edit' : 'Add'} ${labels.title}${kind === 'subType' && !isEdit && parentType ? ` to ${parentType.name}` : ''}`}
      size="sm"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="cloth-form" loading={saving} loadingText="Saving…">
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

        {canSetPosition && (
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
      </form>
    </Modal>
  );
};

export default ClothFormModal;
