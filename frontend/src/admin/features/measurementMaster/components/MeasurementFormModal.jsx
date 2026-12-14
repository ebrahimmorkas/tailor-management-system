import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';
import ImageListInput from '../../../../components/common/ImageListInput';
import { useErrorToast } from '../../../../components/common/Toast';

// Same limits as backend/src/models/MeasurementMaster.js - the backend validates again.
export const MEASUREMENT_NAME_MAX_LENGTH = 100;
export const MEASUREMENT_CODE_MAX_LENGTH = 20;
export const MEASUREMENT_DESCRIPTION_MAX_LENGTH = 250;
const CODE_PATTERN = /^[A-Z0-9_-]+$/;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const NO_IMAGE_RULES = { maxImages: 0, maxSizeMB: null, allowedFormats: [] };

// The saved images as form items.
const toImageItems = (images) => (images || []).map((image) => ({ key: image._id, id: image._id, url: image.url }));

// Same images, same order, nothing new.
const sameImages = (items, saved) => items.length === (saved || []).length
  && items.every((item, i) => !item.file && item.id === saved[i]._id);

/**
 * Create / edit a measurement: name, code, optional description and
 * precedence. The backend sanitizes and validates again; this only catches
 * the obvious mistakes before a round trip.
 *
 * @param {Object|null} props.measurement - the one being edited, or null to create
 * @param {number} props.total - records in the list now (for the precedence hint)
 * @param {{ maxImages, maxSizeMB, allowedFormats }} props.imageRules - this vendor's image limits
 * @param {(values: { name, code, description, precedence, images }, onProgress: Function) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {boolean} [props.canSetPrecedence] - false = no precedence field (the user may not reorder;
 *   a new record goes last, an edited one keeps its place)
 * @param {Function} props.onClose
 */
const MeasurementFormModal = ({ measurement, total, imageRules, canSetPrecedence = true, onSubmit, onClose }) => {
  const isEdit = !!measurement;
  const [name, setName] = useState(measurement?.name || '');
  const [code, setCode] = useState(measurement?.code || '');
  const [description, setDescription] = useState(measurement?.description || '');
  const [precedence, setPrecedence] = useState(measurement ? String(measurement.precedence ?? '') : '');
  const [images, setImages] = useState(() => toImageItems(measurement?.images));
  const [errors, setErrors] = useState({});
  const toastErrors = useErrorToast();
  const [saving, setSaving] = useState(false);
  // Upload progress 0..1 while saving with new images, otherwise null.
  const [progress, setProgress] = useState(null);
  const rules = imageRules || NO_IMAGE_RULES;

  const clearError = (field) => {
    if (errors[field] || errors.form) setErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  const validate = (values) => {
    const found = {};
    if (!values.name) found.name = 'Measurement name is required.';
    else if (values.name.length > MEASUREMENT_NAME_MAX_LENGTH) found.name = `Measurement name must be at most ${MEASUREMENT_NAME_MAX_LENGTH} characters long.`;
    if (!values.code) found.code = 'Code is required.';
    else if (values.code.length > MEASUREMENT_CODE_MAX_LENGTH) found.code = `Code must be at most ${MEASUREMENT_CODE_MAX_LENGTH} characters long.`;
    else if (!CODE_PATTERN.test(values.code)) found.code = 'Code can contain only letters, numbers, - and _ (no spaces).';
    if (values.description.length > MEASUREMENT_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${MEASUREMENT_DESCRIPTION_MAX_LENGTH} characters long.`;
    }
    const precedenceProblem = precedenceError(precedence) || (isEdit && precedence === '' ? 'Precedence is required.' : '');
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

    const unchangedPrecedence = isEdit && Number(precedence) === measurement.precedence;
    if (isEdit && unchangedPrecedence && values.name === measurement.name && values.code === measurement.code
      && values.description === (measurement.description || '') && sameImages(images, measurement.images)) {
      onClose();
      return;
    }

    setSaving(true);
    const hasNewImages = images.some((item) => item.file);
    setProgress(hasNewImages ? 0 : null);
    // Edit: only send a changed precedence (missing = keep its place).
    const result = await onSubmit(
      { ...values, precedence: unchangedPrecedence ? '' : precedence, images },
      hasNewImages ? setProgress : undefined
    );
    setSaving(false);
    setProgress(null);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      const { imageOrder: imageOrderError, ...fieldErrors } = result.fieldErrors || {};
      if (imageOrderError) fieldErrors.images = imageOrderError;
      const hasFieldError = ['name', 'code', 'description', 'precedence', 'images'].some((field) => fieldErrors[field]);
      // A duplicate name / code comes back as a 409 message - show it on the
      // field; an image problem (size, format, count) on the images.
      const message = result.message || 'Could not save the measurement.';
      const isCode = !hasFieldError && /code/i.test(message);
      const isName = !hasFieldError && /named/i.test(message);
      const isImage = !hasFieldError && !isCode && !isName && /image|file/i.test(message);
      setErrors({
        ...fieldErrors,
        ...(isCode ? { code: message } : {}),
        ...(isName ? { name: message } : {}),
        ...(isImage ? { images: message } : {}),
        form: hasFieldError || isCode || isName || isImage ? '' : message,
      });
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit measurement' : 'Add measurement'}
      size="lg"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            type="submit"
            form="measurement-form"
            loading={saving}
            loadingText={progress !== null && progress < 1 ? `Uploading ${Math.round(progress * 100)}%…` : 'Saving…'}
          >
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="measurement-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
        <InputField
          label="Measurement name"
          name="name"
          id="measurement-name"
          placeholder="e.g. Round measurement"
          value={name}
          maxLength={MEASUREMENT_NAME_MAX_LENGTH}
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
          id="measurement-code"
          placeholder="e.g. MAK-01"
          value={code}
          maxLength={MEASUREMENT_CODE_MAX_LENGTH}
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
            id="measurement-description"
            value={description}
            maxLength={MEASUREMENT_DESCRIPTION_MAX_LENGTH}
            rows={3}
            showCharCount
            onChange={(e) => {
              setDescription(e.target.value);
              clearError('description');
            }}
          />
          {errors.description && <p className="mt-1 text-sm text-red-600">{errors.description}</p>}
        </div>
        <ImageListInput
          label="Images (optional)"
          value={images}
          maxImages={rules.maxImages}
          maxSizeMB={rules.maxSizeMB}
          allowedFormats={rules.allowedFormats}
          disabled={saving}
          error={errors.images}
          onChange={(items) => {
            setImages(items);
            clearError('images');
          }}
        />
        {canSetPrecedence && (
          <PrecedenceInput
            id="measurement-precedence"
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

export default MeasurementFormModal;
