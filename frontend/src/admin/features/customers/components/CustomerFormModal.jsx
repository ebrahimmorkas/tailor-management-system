import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import Checkbox from '../../../../components/common/Checkbox/Checkbox';
import { useErrorToast } from '../../../../components/common/Toast';

// Same limits/patterns as backend models/Customer.js - the backend checks
// again; these only catch the obvious mistakes before a round trip.
export const NAME_MAX_LENGTH = 100;
export const EMAIL_MAX_LENGTH = 254;
export const ADDRESS_MAX_LENGTH = 500;
const NAME_PATTERN = /^[A-Za-z]+(?:\.? ?[A-Za-z]+)*\.?$/;
const MOBILE_PATTERN = /^[6-9]\d{9}$/;
const ITS_PATTERN = /^[1-9]\d{7}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const onlyDigits = (value, max) => value.replace(/\D/g, '').slice(0, max);
const collapse = (value) => value.replace(/\s+/g, ' ').trim();

const toForm = (customer) => ({
  billNumber: customer?.billNumber || '',
  name: customer?.name || '',
  phoneNumber: customer?.phoneNumber || '',
  isWhatsappSameAsPhone: !!customer?.isWhatsappSameAsPhone,
  whatsappNumber: customer?.whatsappNumber || '',
  email: customer?.email || '',
  itsNumber: customer?.itsNumber || '',
  address: customer?.address || '',
});

// The vendor's bill number rules (Company Settings) as a client check.
const billNumberError = (value, rules) => {
  const { format, minLength, maxLength, allowSpecialCharacters } = rules;
  if (value.length < minLength || value.length > maxLength) {
    return minLength === maxLength
      ? `Bill number must be exactly ${minLength} characters long.`
      : `Bill number must be ${minLength} to ${maxLength} characters long.`;
  }
  if (format === 'numeric') return /^\d+$/.test(value) ? '' : 'Bill number must contain digits only.';
  if (allowSpecialCharacters) {
    return /^[A-Z0-9]+(?:[-/][A-Z0-9]+)*$/.test(value)
      ? ''
      : 'Only letters, digits, - and / are allowed, starting and ending with a letter or digit.';
  }
  return /^[A-Z0-9]+$/.test(value) ? '' : 'Bill number may contain only letters and digits.';
};

const validate = (form, { isEdit, showIts, billRules, originalBillNumber }) => {
  const errors = {};
  const name = collapse(form.name);
  if (name && name.length > NAME_MAX_LENGTH) errors.name = `Name must be at most ${NAME_MAX_LENGTH} characters long.`;
  else if (name && !NAME_PATTERN.test(name)) errors.name = 'Only English letters, spaces and dots (e.g. M. Hussain).';

  if (form.phoneNumber && !MOBILE_PATTERN.test(form.phoneNumber)) errors.phoneNumber = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.';
  if (form.isWhatsappSameAsPhone && !form.phoneNumber) errors.phoneNumber = 'Enter the phone number, or untick "same as phone".';
  if (!form.isWhatsappSameAsPhone && form.whatsappNumber && !MOBILE_PATTERN.test(form.whatsappNumber)) {
    errors.whatsappNumber = 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.';
  }

  const email = form.email.trim();
  if (email && (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email))) errors.email = 'Enter a valid email address.';
  if (showIts && form.itsNumber && !ITS_PATTERN.test(form.itsNumber)) errors.itsNumber = 'ITS number must be 8 digits and cannot start with 0.';
  if (form.address.trim().length > ADDRESS_MAX_LENGTH) errors.address = `Address must be at most ${ADDRESS_MAX_LENGTH} characters long.`;

  const bill = form.billNumber.trim().toUpperCase();
  const needsBill = isEdit || billRules.generationMode === 'manual';
  if (needsBill) {
    if (!bill) errors.billNumber = 'Bill number is required.';
    else if (bill !== originalBillNumber) {
      const billError = billNumberError(bill, billRules);
      if (billError) errors.billNumber = billError;
    }
  }
  return errors;
};

/**
 * Create / edit a customer. Only the bill number is required (typed in
 * manual mode; assigned by the server in auto mode, editable afterwards).
 *
 * @param {boolean} props.isOpen
 * @param {Object|null} props.customer - the one being edited, or null to create
 * @param {{ displayITSNumberField: boolean, billNumber: Object }} props.config - from get-customers
 * @param {(body: Object) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {Function} props.onClose
 */
const CustomerFormModal = ({ isOpen, customer, config, onSubmit, onClose }) => {
  const [form, setForm] = useState(() => toForm(customer));
  const [errors, setErrors] = useState({});
  const toastErrors = useErrorToast();
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const isEdit = !!customer;
  const showIts = !!config?.displayITSNumberField;
  const billRules = config?.billNumber || { format: 'numeric', generationMode: 'auto', minLength: 1, maxLength: 10 };
  const showBillField = isEdit || billRules.generationMode === 'manual';

  const setField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (next.isWhatsappSameAsPhone) next.whatsappNumber = next.phoneNumber;
      return next;
    });
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
    if (formError) setFormError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const clientErrors = validate(form, { isEdit, showIts, billRules, originalBillNumber: customer?.billNumber });
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      toastErrors(clientErrors);
      return;
    }

    const body = {
      name: collapse(form.name),
      phoneNumber: form.phoneNumber,
      isWhatsappSameAsPhone: form.isWhatsappSameAsPhone,
      whatsappNumber: form.isWhatsappSameAsPhone ? form.phoneNumber : form.whatsappNumber,
      email: form.email.trim(),
      address: form.address.trim(),
    };
    if (showIts) body.itsNumber = form.itsNumber;
    const bill = form.billNumber.trim().toUpperCase();
    // Edit: only send a changed bill number (missing = keep the current one).
    if (showBillField && bill && bill !== customer?.billNumber) body.billNumber = bill;

    setSaving(true);
    const result = await onSubmit(body);
    setSaving(false);
    if (!result.success) {
      toastErrors(result.fieldErrors, result.message || 'Could not save. Please try again.');
      setErrors(result.fieldErrors || {});
      setFormError(result.message || 'Could not save the customer.');
    }
  };

  const billHint = billRules.format === 'numeric'
    ? `Digits only, ${billRules.minLength}–${billRules.maxLength} characters.`
    : `Letters and digits${billRules.allowSpecialCharacters ? ', - and /' : ''}, ${billRules.minLength}–${billRules.maxLength} characters.`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit customer' : 'Add customer'}
      size="xl"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="customer-form" loading={saving} loadingText="Saving…">
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="customer-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{formError}</p>}

        {showBillField ? (
          <div>
            <InputField
              label="Bill No."
              name="billNumber"
              id="customer-bill-number"
              value={form.billNumber}
              maxLength={billRules.maxLength}
              required
              autoComplete="off"
              inputMode={billRules.format === 'numeric' ? 'numeric' : 'text'}
              error={errors.billNumber}
              onChange={(e) => setField('billNumber', billRules.format === 'numeric'
                ? onlyDigits(e.target.value, billRules.maxLength)
                : e.target.value.toUpperCase())}
            />
            <p className="mt-1 text-xs text-gray-500">{billHint}</p>
          </div>
        ) : (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
            The bill number will be assigned automatically. You can change it later by editing the customer.
          </p>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InputField
            label="Name"
            name="name"
            id="customer-name"
            placeholder="e.g. M. Hussain"
            value={form.name}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            autoFocus={!showBillField}
            error={errors.name}
            onChange={(e) => setField('name', e.target.value)}
          />
          <InputField
            label="Email"
            type="email"
            name="email"
            id="customer-email"
            value={form.email}
            maxLength={EMAIL_MAX_LENGTH}
            autoComplete="off"
            error={errors.email}
            onChange={(e) => setField('email', e.target.value)}
          />
          <InputField
            label="Phone number"
            type="tel"
            name="phoneNumber"
            id="customer-phone"
            inputMode="numeric"
            placeholder="10-digit mobile number"
            value={form.phoneNumber}
            maxLength={10}
            autoComplete="off"
            error={errors.phoneNumber}
            onChange={(e) => setField('phoneNumber', onlyDigits(e.target.value, 10))}
          />
          <div className="space-y-2">
            <InputField
              label="WhatsApp number"
              type="tel"
              name="whatsappNumber"
              id="customer-whatsapp"
              inputMode="numeric"
              placeholder="10-digit mobile number"
              value={form.whatsappNumber}
              maxLength={10}
              autoComplete="off"
              disabled={form.isWhatsappSameAsPhone}
              error={errors.whatsappNumber}
              onChange={(e) => setField('whatsappNumber', onlyDigits(e.target.value, 10))}
            />
            <Checkbox
              id="customer-whatsapp-same"
              name="isWhatsappSameAsPhone"
              size="sm"
              label="Phone number and WhatsApp number are same"
              checked={form.isWhatsappSameAsPhone}
              onChange={(e) => setField('isWhatsappSameAsPhone', e.target.checked)}
            />
          </div>
          {showIts && (
            <InputField
              label="ITS number"
              name="itsNumber"
              id="customer-its"
              inputMode="numeric"
              placeholder="8 digits"
              value={form.itsNumber}
              maxLength={8}
              autoComplete="off"
              error={errors.itsNumber}
              onChange={(e) => setField('itsNumber', onlyDigits(e.target.value, 8))}
            />
          )}
        </div>

        <div>
          <TextArea
            label="Address"
            name="address"
            id="customer-address"
            rows={3}
            value={form.address}
            maxLength={ADDRESS_MAX_LENGTH}
            showCharCount
            onChange={(e) => setField('address', e.target.value)}
          />
          {errors.address && <p className="mt-1 text-sm text-red-600" role="alert">{errors.address}</p>}
        </div>
      </form>
    </Modal>
  );
};

export default CustomerFormModal;
