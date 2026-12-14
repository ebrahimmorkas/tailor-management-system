import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';
import ImageListInput from '../../../../components/common/ImageListInput';
import QuantityByOptionInput, { createQuantityRow } from '../../../../components/common/QuantityByOptionInput';
import { useErrorToast } from '../../../../components/common/Toast';
import { sanitizePriceInput, priceError, priceTextToNumber, formatPrice } from '../../../../utils/price';
import { formatNumber } from '../../../../utils/number';
import StockBySize from '../../fabricStock/components/StockBySize';

// Same limits as backend/src/models/FabricMaster.js - the backend validates again.
export const FABRIC_NAME_MAX_LENGTH = 100;
export const FABRIC_CODE_MAX_LENGTH = 20;
export const FABRIC_DESCRIPTION_MAX_LENGTH = 250;
// Opening stock limits - same as backend FabricMaster / FabricStockEntry.
const OPENING_ROLLS_PER_SIZE_MAX = 500;
const OPENING_ROLLS_TOTAL_MAX = 1000;
const CODE_PATTERN = /^[A-Z0-9_-]+$/;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const NO_IMAGE_RULES = { maxImages: 0, maxSizeMB: null, allowedFormats: [] };

// The saved images as form items.
const toImageItems = (images) => (images || []).map((image) => ({ key: image._id, id: image._id, url: image.url }));

// Same images, same order, nothing new.
const sameImages = (items, saved) => items.length === (saved || []).length
  && items.every((item, i) => !item.file && item.id === saved[i]._id);

// Form rows -> [{ rollSize, rolls }] (only call once validated).
const toStockValues = (rows) => rows.map((row) => ({ rollSize: Number(row.option), rolls: Number(row.quantity) }));

// Meters in a row (rolls x size), or null while incomplete.
const rowMeters = (row) => {
  if (!row.option || row.quantity === '') return null;
  return Math.round(Number(row.option) * Number(row.quantity) * 100) / 100;
};

/**
 * Create / edit a fabric: name, code, price per meter, optional description,
 * images and precedence. Opening stock (full rolls per roll size,
 * sizes from Company Settings) only when ADDING - afterwards stock changes
 * only through Fabric Stock, so every change is in its history; the edit form
 * shows it read-only. The backend sanitizes and validates again; this
 * only catches the obvious mistakes before a round trip.
 *
 * @param {Object|null} props.fabric - the one being edited, or null to create
 * @param {number} props.total - records in the list now (for the precedence hint)
 * @param {number[]} props.rollSizes - the vendor's roll sizes (Company Settings), smallest first
 * @param {boolean} [props.canOpenCompanySettings] - show a link to Company Settings when there are no sizes
 * @param {boolean} [props.canOpenStock] - (edit) show a link to Fabric Stock
 * @param {{ maxImages, maxSizeMB, allowedFormats }} props.imageRules - this vendor's image limits
 * @param {(values, onProgress: Function) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {boolean} [props.canSetPrecedence] - false = no precedence field
 * @param {Function} props.onClose
 */
const FabricFormModal = ({
  fabric, total, rollSizes = [], canOpenCompanySettings = false, canOpenStock = false, imageRules, canSetPrecedence = true, onSubmit, onClose,
}) => {
  const isEdit = !!fabric;
  const [name, setName] = useState(fabric?.name || '');
  const [code, setCode] = useState(fabric?.code || '');
  const [price, setPrice] = useState(() => formatPrice(fabric?.pricePerMeter));
  const [description, setDescription] = useState(fabric?.description || '');
  const [stockRows, setStockRows] = useState([]);
  const [precedence, setPrecedence] = useState(fabric ? String(fabric.precedence ?? '') : '');
  const [images, setImages] = useState(() => toImageItems(fabric?.images));
  const [errors, setErrors] = useState({});
  const [stockErrors, setStockErrors] = useState({});
  const toastErrors = useErrorToast();
  const [saving, setSaving] = useState(false);
  // Upload progress 0..1 while saving with new images, otherwise null.
  const [progress, setProgress] = useState(null);
  const rules = imageRules || NO_IMAGE_RULES;

  const sizeOptions = useMemo(
    () => rollSizes.map((size) => ({ value: String(size), label: `${formatNumber(size)} m` })),
    [rollSizes]
  );

  const totals = useMemo(() => stockRows.reduce((sum, row) => {
    const meters = rowMeters(row);
    return {
      rolls: sum.rolls + (row.quantity === '' ? 0 : Number(row.quantity)),
      meters: Math.round((sum.meters + (meters || 0)) * 100) / 100,
    };
  }, { rolls: 0, meters: 0 }), [stockRows]);

  const clearError = (field) => {
    if (errors[field] || errors.form) setErrors((prev) => ({ ...prev, [field]: '', form: '' }));
  };

  // Per-row problems ({ index: { option, quantity } }) - empty when fine.
  const validateStock = () => {
    const found = {};
    if (isEdit) return found;
    stockRows.forEach((row, index) => {
      const rowErrors = {};
      if (!row.option) rowErrors.option = 'Pick a roll size.';
      if (row.quantity === '') rowErrors.quantity = 'Enter the number of rolls (0 or more).';
      else if (Number(row.quantity) > OPENING_ROLLS_PER_SIZE_MAX) rowErrors.quantity = `At most ${OPENING_ROLLS_PER_SIZE_MAX} rolls per size.`;
      if (Object.keys(rowErrors).length) found[index] = rowErrors;
    });
    return found;
  };

  const validate = (values) => {
    const found = {};
    if (!values.name) found.name = 'Fabric name is required.';
    else if (values.name.length > FABRIC_NAME_MAX_LENGTH) found.name = `Fabric name must be at most ${FABRIC_NAME_MAX_LENGTH} characters long.`;
    if (!values.code) found.code = 'Code is required.';
    else if (values.code.length > FABRIC_CODE_MAX_LENGTH) found.code = `Code must be at most ${FABRIC_CODE_MAX_LENGTH} characters long.`;
    else if (!CODE_PATTERN.test(values.code)) found.code = 'Code can contain only letters, numbers, - and _ (no spaces).';
    const priceProblem = priceError(price, { required: true, label: 'Price per meter' });
    if (priceProblem) found.pricePerMeter = priceProblem;
    if (values.description.length > FABRIC_DESCRIPTION_MAX_LENGTH) {
      found.description = `Description must be at most ${FABRIC_DESCRIPTION_MAX_LENGTH} characters long.`;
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
    const foundStock = validateStock();
    if (Object.keys(foundStock).length) found.stock = 'Fix the highlighted stock rows.';
    else if (!isEdit && totals.rolls > OPENING_ROLLS_TOTAL_MAX) found.stock = `Opening stock can have at most ${OPENING_ROLLS_TOTAL_MAX} rolls in all - add the rest from Fabric Stock afterwards.`;
    setErrors(found);
    setStockErrors(foundStock);
    toastErrors(found);
    if (Object.keys(found).length > 0) return;

    const stock = isEdit ? undefined : toStockValues(stockRows);
    const unchangedPrecedence = isEdit && Number(precedence) === fabric.precedence;
    if (isEdit && unchangedPrecedence && values.name === fabric.name && values.code === fabric.code
      && priceTextToNumber(price) === (fabric.pricePerMeter ?? null)
      && values.description === (fabric.description || '')
      && sameImages(images, fabric.images)) {
      onClose();
      return;
    }

    setSaving(true);
    const hasNewImages = images.some((item) => item.file);
    setProgress(hasNewImages ? 0 : null);
    // Edit: only send a changed precedence (missing = keep its place).
    const result = await onSubmit(
      { ...values, pricePerMeter: priceTextToNumber(price), stock, precedence: unchangedPrecedence ? '' : precedence, images },
      hasNewImages ? setProgress : undefined
    );
    setSaving(false);
    setProgress(null);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      const { imageOrder: imageOrderError, ...fieldErrors } = result.fieldErrors || {};
      if (imageOrderError) fieldErrors.images = imageOrderError;
      const hasFieldError = ['name', 'code', 'pricePerMeter', 'description', 'stock', 'precedence', 'images'].some((field) => fieldErrors[field]);
      // A duplicate name / code comes back as a 409 message - show it on the
      // field; a stock problem on the stock; an image problem (size,
      // format, count) on the images.
      const message = result.message || 'Could not save the fabric.';
      const isCode = !hasFieldError && /code/i.test(message);
      const isName = !hasFieldError && /named/i.test(message);
      const isStock = !hasFieldError && !isCode && !isName && /roll size|stock/i.test(message);
      const isImage = !hasFieldError && !isCode && !isName && !isStock && /image|file/i.test(message);
      setErrors({
        ...fieldErrors,
        ...(isCode ? { code: message } : {}),
        ...(isName ? { name: message } : {}),
        ...(isStock ? { stock: message } : {}),
        ...(isImage ? { images: message } : {}),
        form: hasFieldError || isCode || isName || isStock || isImage ? '' : message,
      });
    }
  };

  const noSizes = rollSizes.length === 0;

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit fabric' : 'Add fabric'}
      size="lg"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button
            type="submit"
            form="fabric-form"
            loading={saving}
            loadingText={progress !== null && progress < 1 ? `Uploading ${Math.round(progress * 100)}%…` : 'Saving…'}
          >
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="fabric-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InputField
            label="Fabric name"
            name="name"
            id="fabric-name"
            placeholder="e.g. Cotton white"
            value={name}
            maxLength={FABRIC_NAME_MAX_LENGTH}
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
            id="fabric-code"
            placeholder="e.g. FAB-01"
            value={code}
            maxLength={FABRIC_CODE_MAX_LENGTH}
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
          <InputField
            label="Price per meter"
            name="pricePerMeter"
            id="fabric-price"
            placeholder="e.g. 250"
            value={price}
            inputMode="decimal"
            required
            autoComplete="off"
            error={errors.pricePerMeter}
            onChange={(e) => {
              setPrice(sanitizePriceInput(e.target.value));
              clearError('pricePerMeter');
            }}
          />
          {!errors.pricePerMeter && <p className="mt-1 text-xs text-gray-500">The price of one meter of this fabric. 0 is allowed.</p>}
        </div>
        <div>
          <TextArea
            label="Description (optional)"
            name="description"
            id="fabric-description"
            value={description}
            maxLength={FABRIC_DESCRIPTION_MAX_LENGTH}
            rows={3}
            showCharCount
            onChange={(e) => {
              setDescription(e.target.value);
              clearError('description');
            }}
          />
          {errors.description && <p className="mt-1 text-sm text-red-600">{errors.description}</p>}
        </div>

        {isEdit ? (
          <section className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3 sm:p-4" aria-labelledby="fabric-stock-heading">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 id="fabric-stock-heading" className="text-sm font-semibold text-gray-900">Stock</h3>
                <p className="text-xs text-gray-500">Stock is changed in Fabric Stock, so every change is kept in its history.</p>
              </div>
              {canOpenStock && !fabric.stockUnlimited && (
                <Link to="/admin/fabric-stock" className="text-sm font-medium text-blue-700 underline hover:text-blue-900">Manage stock</Link>
              )}
            </div>
            <StockBySize fabric={fabric} />
          </section>
        ) : (
          <section className="space-y-3 rounded-xl border border-gray-200 p-3 sm:p-4" aria-labelledby="fabric-stock-heading">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 id="fabric-stock-heading" className="text-sm font-semibold text-gray-900">Opening stock (optional)</h3>
                <p className="text-xs text-gray-500">Full rolls of each size you have now. Later changes are made in Fabric Stock.</p>
              </div>
              {stockRows.length > 0 && (
                <div className="rounded-lg bg-blue-50 px-3 py-1.5 text-right text-xs text-blue-900">
                  <span className="font-semibold tabular-nums">{formatNumber(totals.rolls, 0)}</span> {totals.rolls === 1 ? 'roll' : 'rolls'}
                  {' · '}
                  <span className="font-semibold tabular-nums">{formatNumber(totals.meters)}</span> m in total
                </div>
              )}
            </div>

            {noSizes && (
              <div className="rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
                Add roll sizes in Company Settings first.
                {canOpenCompanySettings && (
                  <>
                    {' '}
                    <Link to="/admin/company-settings" className="font-medium text-blue-700 underline hover:text-blue-900">
                      Open Company Settings
                    </Link>
                  </>
                )}
              </div>
            )}

            {(!noSizes || stockRows.length > 0) && (
              <QuantityByOptionInput
                id="fabric-stock"
                options={sizeOptions}
                rows={stockRows}
                optionLabel="Roll size"
                quantityLabel="Number of rolls"
                optionPlaceholder="Select size"
                retiredOptionLabel={(value) => `${formatNumber(Number(value))} m`}
                addLabel="Add roll size"
                emptyText="No stock entered."
                rowErrors={stockErrors}
                error={errors.stock}
                disabled={saving}
                renderRowSummary={(row) => {
                  const meters = rowMeters(row);
                  return meters === null ? '' : `= ${formatNumber(meters)} m`;
                }}
                onChange={(rows) => {
                  setStockRows(rows);
                  setStockErrors({});
                  clearError('stock');
                }}
              />
            )}
          </section>
        )}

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
            id="fabric-precedence"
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

export default FabricFormModal;
