import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import SegmentedControl from '../../../../components/common/SegmentedControl';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';
import { useErrorToast } from '../../../../components/common/Toast';
import { DEFAULT_WORK_LOCATION, WORK_LOCATION_OPTIONS } from '../constants/workLocation';

// Same limits as backend/src/models/WorkMaster.js - the backend validates again.
export const WORK_NAME_MAX_LENGTH = 100;
export const WORK_DESCRIPTION_MAX_LENGTH = 250;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const FIELDS = ['name', 'description', 'workLocation', 'precedence'];

/**
 * Create / edit a work: name, optional description, In House / Out House
 * and precedence. The backend sanitizes and validates again; this only
 * catches the obvious mistakes before a round trip.
 *
 * @param {Object|null} props.work - the one being edited, or null to create
 * @param {number} props.total - works in the list now (for the precedence hint)
 * @param {boolean} [props.canSetPrecedence] - false = no precedence field (the user may not
 *   reorder; a new work goes last, an edited one keeps its place)
 * @param {(values) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {Function} props.onClose
 */
const WorkFormModal = ({ work, total, canSetPrecedence = true, onSubmit, onClose }) => {
  const isEdit = !!work;
  const [name, setName] = useState(work?.name || '');
  const [description, setDescription] = useState(work?.description || '');
  const [workLocation, setWorkLocation] = useState(work?.workLocation || DEFAULT_WORK_LOCATION);
  const [precedence, setPrecedence] = useState(work ? String(work.precedence ?? '') : '');
  const [errors, setErrors] = useState({});
  const toastErrors = useErrorToast();
  const [saving, setSaving] = useState(false);

  const clearError = (field) => {
    if (errors[field] || errors.form) setErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  const validate = (values) => {
    const found = {};
    if (!values.name) found.name = 'Work name is required.';
    else if (values.name.length > WORK_NAME_MAX_LENGTH) found.name = `Work name must be at most ${WORK_NAME_MAX_LENGTH} characters long.`;
    if (values.description.length > WORK_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${WORK_DESCRIPTION_MAX_LENGTH} characters long.`;
    }
    const precedenceProblem = canSetPrecedence
      ? precedenceError(precedence) || (isEdit && precedence === '' ? 'Precedence is required.' : '')
      : '';
    if (precedenceProblem) found.precedence = precedenceProblem;
    return found;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const values = { name: cleanText(name), description: cleanText(description), workLocation };
    const found = validate(values);
    setErrors(found);
    toastErrors(found);
    if (Object.keys(found).length > 0) return;

    const unchangedPrecedence = !canSetPrecedence || (isEdit && Number(precedence) === work.precedence);
    if (isEdit && unchangedPrecedence && values.name === work.name && values.workLocation === work.workLocation
      && values.description === (work.description || '')) {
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
      // A duplicate name comes back as a 409 message - show it on the field.
      const message = result.message || 'Could not save the work.';
      const isName = !hasFieldError && /named/i.test(message);
      setErrors({
        ...fieldErrors,
        ...(isName ? { name: message } : {}),
        form: hasFieldError || isName ? '' : message,
      });
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit work' : 'Add work'}
      size="lg"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="work-form" loading={saving} loadingText="Saving…">
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="work-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{errors.form}</p>}
        <InputField
          label="Work name"
          name="name"
          id="work-name"
          placeholder="e.g. Cutting"
          value={name}
          maxLength={WORK_NAME_MAX_LENGTH}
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
          <span id="work-location-label" className="mb-1 block text-sm font-medium text-gray-700">
            Where is this work done? <span className="text-red-500">*</span>
          </span>
          <SegmentedControl
            ariaLabel="Where is this work done"
            options={WORK_LOCATION_OPTIONS}
            value={workLocation}
            size="md"
            fullWidth
            disabled={saving}
            onChange={(value) => {
              setWorkLocation(value);
              clearError('workLocation');
            }}
          />
          <p className="mt-1 text-xs text-gray-500">In House: done in your own shop. Out House: sent outside to be done.</p>
          {errors.workLocation && <p className="mt-1 text-sm text-red-600">{errors.workLocation}</p>}
        </div>
        <div>
          <TextArea
            label="Description (optional)"
            name="description"
            id="work-description"
            placeholder="e.g. Cutting the cloth to the customer's measurements."
            value={description}
            maxLength={WORK_DESCRIPTION_MAX_LENGTH}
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
            id="work-precedence"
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

export default WorkFormModal;
