import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';
import { useErrorToast } from '../../../../components/common/Toast';

// Same limits as backend/src/models/DesignationMaster.js - the backend validates again.
export const DESIGNATION_NAME_MAX_LENGTH = 100;
export const DESIGNATION_CODE_MAX_LENGTH = 20;
export const DESIGNATION_DESCRIPTION_MAX_LENGTH = 250;
const CODE_PATTERN = /^[A-Z0-9_-]+$/;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const FIELDS = ['name', 'code', 'description', 'precedence'];

/**
 * Create / edit a designation: name, code, optional description and
 * precedence. The backend sanitizes and validates again; this only catches
 * the obvious mistakes before a round trip.
 *
 * @param {Object|null} props.designation - the one being edited, or null to create
 * @param {number} props.total - records in the list now (for the precedence hint)
 * @param {(values: { name, code, description, precedence }) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {boolean} [props.canSetPrecedence] - false = no precedence field (the user may not reorder;
 *   a new record goes last, an edited one keeps its place)
 * @param {Function} props.onClose
 */
const DesignationFormModal = ({ designation, total, canSetPrecedence = true, onSubmit, onClose }) => {
  const isEdit = !!designation;
  const [name, setName] = useState(designation?.name || '');
  const [code, setCode] = useState(designation?.code || '');
  const [description, setDescription] = useState(designation?.description || '');
  const [precedence, setPrecedence] = useState(designation ? String(designation.precedence ?? '') : '');
  const [errors, setErrors] = useState({});
  const toastErrors = useErrorToast();
  const [saving, setSaving] = useState(false);

  const clearError = (field) => {
    if (errors[field] || errors.form) setErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  const validate = (values) => {
    const found = {};
    if (!values.name) found.name = 'Designation name is required.';
    else if (values.name.length > DESIGNATION_NAME_MAX_LENGTH) found.name = `Designation name must be at most ${DESIGNATION_NAME_MAX_LENGTH} characters long.`;
    if (!values.code) found.code = 'Designation code is required.';
    else if (values.code.length > DESIGNATION_CODE_MAX_LENGTH) found.code = `Designation code must be at most ${DESIGNATION_CODE_MAX_LENGTH} characters long.`;
    else if (!CODE_PATTERN.test(values.code)) found.code = 'Designation code can contain only letters, numbers, - and _ (no spaces).';
    if (values.description.length > DESIGNATION_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${DESIGNATION_DESCRIPTION_MAX_LENGTH} characters long.`;
    }
    const precedenceProblem = canSetPrecedence
      ? precedenceError(precedence) || (isEdit && precedence === '' ? 'Precedence is required.' : '')
      : '';
    if (precedenceProblem) found.precedence = precedenceProblem;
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
    toastErrors(found);
    if (Object.keys(found).length > 0) return;

    const unchangedPrecedence = !canSetPrecedence || (isEdit && Number(precedence) === designation.precedence);
    if (isEdit && unchangedPrecedence && values.name === designation.name && values.code === designation.code
      && values.description === (designation.description || '')) {
      onClose();
      return;
    }

    setSaving(true);
    // Edit: only send a changed precedence (missing = keep its place).
    const result = await onSubmit({ ...values, precedence: unchangedPrecedence ? '' : precedence });
    setSaving(false);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      const fieldErrors = result.fieldErrors || {};
      const hasFieldError = FIELDS.some((field) => fieldErrors[field]);
      // A duplicate name / code comes back as a 409 message - show it on the field.
      const message = result.message || 'Could not save the designation.';
      const isCode = !hasFieldError && /code/i.test(message);
      const isName = !hasFieldError && /named/i.test(message);
      setErrors({
        ...fieldErrors,
        ...(isCode ? { code: message } : {}),
        ...(isName ? { name: message } : {}),
        form: hasFieldError || isCode || isName ? '' : message,
      });
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit designation' : 'Add designation'}
      size="lg"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="designation-form" loading={saving} loadingText="Saving…">
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="designation-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{errors.form}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <InputField
              label="Designation name"
              name="name"
              id="designation-name"
              placeholder="e.g. Master Tailor"
              value={name}
              maxLength={DESIGNATION_NAME_MAX_LENGTH}
              required
              autoFocus
              autoComplete="off"
              error={errors.name}
              onChange={(e) => {
                setName(e.target.value);
                clearError('name');
              }}
            />
          </div>
          <InputField
            label="Designation code"
            name="code"
            id="designation-code"
            placeholder="e.g. MT-01"
            value={code}
            maxLength={DESIGNATION_CODE_MAX_LENGTH}
            required
            autoComplete="off"
            error={errors.code}
            onChange={(e) => {
              setCode(e.target.value.toUpperCase());
              clearError('code');
            }}
          />
        </div>
        <div>
          <TextArea
            label="Description (optional)"
            name="description"
            id="designation-description"
            placeholder="What this person does, e.g. Takes measurements and cuts the cloth."
            value={description}
            maxLength={DESIGNATION_DESCRIPTION_MAX_LENGTH}
            rows={3}
            showCharCount
            onChange={(e) => {
              setDescription(e.target.value);
              clearError('description');
            }}
          />
          {errors.description && <p className="mt-1 text-sm text-red-600">{errors.description}</p>}
        </div>
        {canSetPrecedence && (
          <PrecedenceInput
            id="designation-precedence"
            value={precedence}
            isEdit={isEdit}
            total={total}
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

export default DesignationFormModal;
