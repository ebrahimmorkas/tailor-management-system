import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';
import ImageListInput from '../../../../components/common/ImageListInput';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import { EMBROIDERY_TYPE_OPTIONS } from '../constants/embroideryType';
import { useErrorToast } from '../../../../components/common/Toast';
import { sanitizePriceInput, priceError, priceTextToNumber, formatPrice } from '../../../../utils/price';

// Same limits as backend/src/models/EmbroideryMaster.js - the backend validates again.
export const EMBROIDERY_NAME_MAX_LENGTH = 100;
export const EMBROIDERY_CODE_MAX_LENGTH = 20;
export const EMBROIDERY_DESCRIPTION_MAX_LENGTH = 250;
const CODE_PATTERN = /^[A-Z0-9_-]+$/;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const NO_IMAGE_RULES = { maxImages: 0, maxSizeMB: null, allowedFormats: [] };

// The saved images as form items.
const toImageItems = (images) => (images || []).map((image) => ({ key: image._id, id: image._id, url: image.url }));

// Same images, same order, nothing new.
const sameImages = (items, saved) => items.length === (saved || []).length
  && items.every((item, i) => !item.file && item.id === saved[i]._id);

/**
 * Create / edit an embroidery: name, type (hand / machine - the same name may
 * exist once per type), code, price, optional description and
 * precedence. The backend sanitizes and validates again; this only catches
 * the obvious mistakes before a round trip.
 *
 * @param {Object|null} props.embroidery - the one being edited, or null to create
 * @param {number} props.total - records in the list now (for the precedence hint)
 * @param {{ maxImages, maxSizeMB, allowedFormats }} props.imageRules - this vendor's image limits
 * @param {(values: { name, embroideryType, code, price, description, precedence, images }, onProgress: Function) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {boolean} [props.canSetPrecedence] - false = no precedence field (the user may not reorder;
 *   a new record goes last, an edited one keeps its place)
 * @param {Function} props.onClose
 */
const EmbroideryFormModal = ({ embroidery, total, imageRules, canSetPrecedence = true, onSubmit, onClose }) => {
  const isEdit = !!embroidery;
  const [name, setName] = useState(embroidery?.name || '');
  const [embroideryType, setEmbroideryType] = useState(embroidery?.embroideryType || '');
  const [code, setCode] = useState(embroidery?.code || '');
  const [price, setPrice] = useState(() => formatPrice(embroidery?.price));
  const [description, setDescription] = useState(embroidery?.description || '');
  const [precedence, setPrecedence] = useState(embroidery ? String(embroidery.precedence ?? '') : '');
  const [images, setImages] = useState(() => toImageItems(embroidery?.images));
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
    if (!values.name) found.name = 'Embroidery name is required.';
    else if (values.name.length > EMBROIDERY_NAME_MAX_LENGTH) found.name = `Embroidery name must be at most ${EMBROIDERY_NAME_MAX_LENGTH} characters long.`;
    if (!values.embroideryType) found.embroideryType = 'Choose hand or machine embroidery.';
    if (!values.code) found.code = 'Code is required.';
    else if (values.code.length > EMBROIDERY_CODE_MAX_LENGTH) found.code = `Code must be at most ${EMBROIDERY_CODE_MAX_LENGTH} characters long.`;
    else if (!CODE_PATTERN.test(values.code)) found.code = 'Code can contain only letters, numbers, - and _ (no spaces).';
    const priceProblem = priceError(price, { required: true });
    if (priceProblem) found.price = priceProblem;
    if (values.description.length > EMBROIDERY_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${EMBROIDERY_DESCRIPTION_MAX_LENGTH} characters long.`;
    }
    const precedenceProblem = precedenceError(precedence) || (isEdit && precedence === '' ? 'Precedence is required.' : '');
    if (precedenceProblem) found.precedence = precedenceProblem;
    return found;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const values = {
      name: cleanText(name),
      embroideryType,
      code: code.trim().toUpperCase(),
      description: cleanText(description),
    };
    const found = validate(values);
    setErrors(found);
    toastErrors(found);
    if (Object.keys(found).length > 0) return;

    const unchangedPrecedence = isEdit && Number(precedence) === embroidery.precedence;
    if (isEdit && unchangedPrecedence && values.name === embroidery.name && embroideryType === embroidery.embroideryType && values.code === embroidery.code
      && priceTextToNumber(price) === (embroidery.price ?? null)
      && values.description === (embroidery.description || '') && sameImages(images, embroidery.images)) {
      onClose();
      return;
    }

    setSaving(true);
    const hasNewImages = images.some((item) => item.file);
    setProgress(hasNewImages ? 0 : null);
    // Edit: only send a changed precedence (missing = keep its place).
    const result = await onSubmit(
      { ...values, price: priceTextToNumber(price), precedence: unchangedPrecedence ? '' : precedence, images },
      hasNewImages ? setProgress : undefined
    );
    setSaving(false);
    setProgress(null);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      const { imageOrder: imageOrderError, ...fieldErrors } = result.fieldErrors || {};
      if (imageOrderError) fieldErrors.images = imageOrderError;
      const hasFieldError = ['name', 'embroideryType', 'code', 'price', 'description', 'precedence', 'images'].some((field) => fieldErrors[field]);
      // A duplicate name / code comes back as a 409 message - show it on the
      // field; an image problem (size, format, count) on the images.
      const message = result.message || 'Could not save the embroidery.';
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
      title={isEdit ? 'Edit embroidery' : 'Add embroidery'}
      size="lg"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            type="submit"
            form="embroidery-form"
            loading={saving}
            loadingText={progress !== null && progress < 1 ? `Uploading ${Math.round(progress * 100)}%…` : 'Saving…'}
          >
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="embroidery-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
        <InputField
          label="Embroidery name"
          name="name"
          id="embroidery-name"
          placeholder="e.g. Zari border"
          value={name}
          maxLength={EMBROIDERY_NAME_MAX_LENGTH}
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
          <p className="mb-1 text-sm font-medium text-gray-700">Type <span className="text-red-500">*</span></p>
          <SegmentedControl
            ariaLabel="Embroidery type"
            size="md"
            fullWidth
            options={EMBROIDERY_TYPE_OPTIONS}
            value={embroideryType}
            disabled={saving}
            onChange={(value) => {
              setEmbroideryType(value);
              clearError('embroideryType');
              // The same name may be free with the other type.
              clearError('name');
            }}
          />
          {errors.embroideryType
            ? <p className="mt-1 text-sm text-red-600" role="alert">{errors.embroideryType}</p>
            : <p className="mt-1 text-xs text-gray-500">The same name can be added once as hand and once as machine embroidery.</p>}
        </div>
        <InputField
          label="Code"
          name="code"
          id="embroidery-code"
          placeholder="e.g. EMB-01"
          value={code}
          maxLength={EMBROIDERY_CODE_MAX_LENGTH}
          required
          autoComplete="off"
          error={errors.code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            clearError('code');
          }}
        />
        <div>
          <InputField
            label="Price for one piece"
            name="price"
            id="embroidery-price"
            placeholder="e.g. 300"
            value={price}
            inputMode="decimal"
            required
            autoComplete="off"
            error={errors.price}
            onChange={(e) => {
              setPrice(sanitizePriceInput(e.target.value));
              clearError('price');
            }}
          />
          {!errors.price && (
            <p className="mt-1 text-xs text-gray-500">Added to an order's amount for every piece this embroidery is tagged on. It can still be changed on each order.</p>
          )}
        </div>
        <div>
          <TextArea
            label="Description (optional)"
            name="description"
            id="embroidery-description"
            value={description}
            maxLength={EMBROIDERY_DESCRIPTION_MAX_LENGTH}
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
            id="embroidery-precedence"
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

export default EmbroideryFormModal;
