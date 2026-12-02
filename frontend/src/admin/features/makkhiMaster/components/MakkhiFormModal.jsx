import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';

// Same limits as backend/src/models/MakkhiMaster.js - the backend validates again.
export const MAKKHI_NAME_MAX_LENGTH = 100;
export const MAKKHI_CODE_MAX_LENGTH = 20;
export const MAKKHI_DESCRIPTION_MAX_LENGTH = 250;
const CODE_PATTERN = /^[A-Z0-9_-]+$/;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

/**
 * Create / edit a makkhi: name, code, optional description and position
 * (precedence). The backend sanitizes and validates again; this only catches
 * the obvious mistakes before a round trip.
 *
 * @param {Object|null} props.makkhi - the one being edited, or null to create
 * @param {number} props.total - records in the list now (for the position hint)
 * @param {(values: { name, code, description, precedence }) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {Function} props.onClose
 */
const MakkhiFormModal = ({ makkhi, total, onSubmit, onClose }) => {
  const isEdit = !!makkhi;
  const [name, setName] = useState(makkhi?.name || '');
  const [code, setCode] = useState(makkhi?.code || '');
  const [description, setDescription] = useState(makkhi?.description || '');
  const [precedence, setPrecedence] = useState(makkhi ? String(makkhi.precedence ?? '') : '');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const clearError = (field) => {
    if (errors[field] || errors.form) setErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  const validate = (values) => {
    const found = {};
    if (!values.name) found.name = 'Makkhi name is required.';
    else if (values.name.length > MAKKHI_NAME_MAX_LENGTH) found.name = `Makkhi name must be at most ${MAKKHI_NAME_MAX_LENGTH} characters long.`;
    if (!values.code) found.code = 'Code is required.';
    else if (values.code.length > MAKKHI_CODE_MAX_LENGTH) found.code = `Code must be at most ${MAKKHI_CODE_MAX_LENGTH} characters long.`;
    else if (!CODE_PATTERN.test(values.code)) found.code = 'Code can contain only letters, numbers, - and _ (no spaces).';
    if (values.description.length > MAKKHI_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${MAKKHI_DESCRIPTION_MAX_LENGTH} characters long.`;
    }
    const positionProblem = precedenceError(precedence) || (isEdit && precedence === '' ? 'Position is required.' : '');
    if (positionProblem) found.precedence = positionProblem;
    return found;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const values = {
      name: cleanText(name),
      code: code.trim().toUpperCase(),
      description: cleanText(description),
    };
    const found = validate(values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const unchangedPosition = isEdit && Number(precedence) === makkhi.precedence;
    if (isEdit && unchangedPosition && values.name === makkhi.name && values.code === makkhi.code
      && values.description === (makkhi.description || '')) {
      onClose();
      return;
    }

    setSaving(true);
    // Edit: only send a changed position (missing = keep its place).
    const result = await onSubmit({ ...values, precedence: unchangedPosition ? '' : precedence });
    setSaving(false);
    if (!result.success) {
      const fieldErrors = result.fieldErrors || {};
      const hasFieldError = ['name', 'code', 'description', 'precedence'].some((field) => fieldErrors[field]);
      // A duplicate name / code comes back as a 409 message - show it on the field.
      const message = result.message || 'Could not save the makkhi.';
      setErrors({
        ...fieldErrors,
        ...(!hasFieldError && /code/i.test(message) ? { code: message } : {}),
        ...(!hasFieldError && /named/i.test(message) ? { name: message } : {}),
        form: hasFieldError || /code|named/i.test(message) ? '' : message,
      });
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit makkhi' : 'Add makkhi'}
      size="md"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="makkhi-form" loading={saving} loadingText="Saving…">
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="makkhi-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
        <InputField
          label="Makkhi name"
          name="name"
          id="makkhi-name"
          placeholder="e.g. Round makkhi"
          value={name}
          maxLength={MAKKHI_NAME_MAX_LENGTH}
          required
          autoFocus
          autoComplete="off"
          error={errors.name}
          onChange={(e) => {
            setName(e.target.value);
            clearError('name');
          }}
        />
        <InputField
          label="Code"
          name="code"
          id="makkhi-code"
          placeholder="e.g. MAK-01"
          value={code}
          maxLength={MAKKHI_CODE_MAX_LENGTH}
          required
          autoComplete="off"
          error={errors.code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            clearError('code');
          }}
        />
        <div>
          <TextArea
            label="Description (optional)"
            name="description"
            id="makkhi-description"
            value={description}
            maxLength={MAKKHI_DESCRIPTION_MAX_LENGTH}
            rows={3}
            showCharCount
            onChange={(e) => {
              setDescription(e.target.value);
              clearError('description');
            }}
          />
          {errors.description && <p className="mt-1 text-sm text-red-600">{errors.description}</p>}
        </div>
        <PrecedenceInput
          id="makkhi-precedence"
          value={precedence}
          isEdit={isEdit}
          total={total}
          error={errors.precedence}
          onChange={(value) => {
            setPrecedence(value);
            clearError('precedence');
          }}
        />
      </form>
    </Modal>
  );
};

export default MakkhiFormModal;
