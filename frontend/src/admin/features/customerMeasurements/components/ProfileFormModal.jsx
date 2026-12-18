import { useCallback, useMemo, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import InputField from '../../../../components/common/InputField/InputField';
import TextArea from '../../../../components/common/TextArea/TextArea';
import FieldGrid from '../../../../components/common/FieldGrid/FieldGrid';
import Alert from '../../../../components/common/Alert/Alert';
import { useErrorToast } from '../../../../components/common/Toast';
import * as api from '../api/customerMeasurementsApi';
import { valuesOf } from '../utils/profiles';

const NAME_PATTERN = /^[\p{L}\p{N} .()'&/-]+$/u;

/**
 * Add or change one of a customer's saved measurements: the cloth (new only),
 * the sub types sharing these values, a name (when several are allowed), the
 * values and a description.
 *
 * @param {Object} props.formData - getFormData result (clothTypes, measurements, access, limits)
 * @param {string} props.customerId
 * @param {Array} props.profiles - the customer's profiles (to keep one per sub type)
 * @param {Object|null} props.profile - the one to change; null = new
 * @param {string} [props.clothTypeId] - new: the cloth picked first
 * @param {Function} props.onClose
 * @param {(message: string) => void} props.onSaved
 */
const ProfileFormModal = ({ formData, customerId, profiles, profile = null, clothTypeId: initialCloth = '', onClose, onSaved }) => {
  const toastErrors = useErrorToast();
  const { limits, access } = formData;
  const isEdit = !!profile;
  const [clothTypeId, setClothTypeId] = useState(profile?.clothTypeId || initialCloth);
  const [subTypeIds, setSubTypeIds] = useState(profile?.subTypeIds || []);
  const [name, setName] = useState(profile?.name || '');
  const [values, setValues] = useState(() => valuesOf(profile));
  const [description, setDescription] = useState(profile?.description || '');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const clothType = formData.clothTypes.find((t) => t._id === clothTypeId) || null;
  const fields = useMemo(() => formData.measurements.map((m) => ({ key: m._id, label: m.name, placeholder: m.code || '' })), [formData.measurements]);
  // One profile per sub type: sub types another profile already has are not offered.
  const takenElsewhere = useMemo(() => {
    if (access.multiple) return new Set();
    return new Set(profiles
      .filter((p) => p.clothTypeId === clothTypeId && p._id !== profile?._id)
      .flatMap((p) => p.subTypeIds));
  }, [access.multiple, profiles, clothTypeId, profile]);
  const subTypeOptions = (clothType?.subTypes || [])
    .filter((s) => !takenElsewhere.has(s._id) || subTypeIds.includes(s._id))
    .map((s) => ({ value: s._id, label: s.name }));
  const hasSubTypes = (clothType?.subTypes || []).length > 0;

  const changeValue = useCallback((key, value) => {
    setValues((prev) => ({ ...prev, [key]: value.slice(0, limits.valueMaxLength) }));
  }, [limits.valueMaxLength]);

  const validate = () => {
    const found = {};
    if (!clothTypeId) found.clothTypeId = 'Pick the cloth.';
    if (access.multiple && name.trim() && !NAME_PATTERN.test(name.trim())) found.name = "Name can only have letters, numbers, spaces and . ( ) - / ' &";
    const filled = Object.values(values).some((v) => String(v || '').trim());
    if (!filled && !description.trim()) found.values = 'Enter at least one measurement or a description.';
    if (description.length > limits.descriptionMaxLength) found.description = `At most ${limits.descriptionMaxLength} characters.`;
    return found;
  };

  const save = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      toastErrors(found);
      return;
    }
    const body = {
      subTypeIds,
      name: access.multiple ? name.trim() || null : null,
      measurements: Object.entries(values).filter(([, v]) => String(v || '').trim()).map(([measurementId, value]) => ({ measurementId, value: value.trim() })),
      description: description.trim() || null,
    };
    setSaving(true);
    try {
      const result = isEdit
        ? await api.updateProfile(profile._id, body)
        : await api.createProfile({ ...body, customerId, clothTypeId });
      onSaved(result?.message || 'Measurements saved.');
    } catch (err) {
      setErrors({ form: err.message });
      toastErrors(err.errors, err.message || 'Could not save the measurements.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title={isEdit ? `Change ${profile.clothTypeName} measurements` : 'Add measurements'}
      size="xl"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} loading={saving} loadingText="Saving…">Save</Button>
        </div>
      )}
    >
      <div className="space-y-4">
        {errors.form && <Alert variant="error">{errors.form}</Alert>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!isEdit && (
            <Dropdown
              id="profile-cloth"
              label="Cloth"
              required
              searchable
              options={formData.clothTypes.map((t) => ({ value: t._id, label: t.name }))}
              value={clothTypeId}
              error={errors.clothTypeId}
              onChange={(value) => {
                setClothTypeId(value || '');
                setSubTypeIds([]);
              }}
              placeholder="Pick a cloth"
            />
          )}
          {hasSubTypes && (
            <Dropdown
              id="profile-sub-types"
              label="Sub types with these measurements"
              multiple
              searchable
              options={subTypeOptions}
              value={subTypeIds}
              onChange={(ids) => setSubTypeIds(ids || [])}
              placeholder="Pick one or more sub types"
              helperText="Pick every sub type that uses the same measurements (e.g. Kurta A and B)."
            />
          )}
          {access.multiple && (
            <InputField
              id="profile-name"
              label="Whose measurements (name)"
              placeholder="e.g. Self, Son, Ali"
              value={name}
              maxLength={limits.nameMaxLength}
              error={errors.name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </div>

        <div>
          <p className="mb-2 text-sm font-semibold text-gray-800">Measurements</p>
          {errors.values && <p className="mb-2 text-sm text-red-600" role="alert">{errors.values}</p>}
          <FieldGrid
            idPrefix="profile-values"
            fields={fields}
            values={values}
            onChange={changeValue}
            maxLength={limits.valueMaxLength}
            emptyText="No active measurements in Measurement Master."
          />
        </div>

        <div>
          <TextArea
            id="profile-description"
            label="Description"
            placeholder="Notes kept with these measurements (optional)"
            rows={3}
            value={description}
            maxLength={limits.descriptionMaxLength}
            showCharCount
            onChange={(e) => setDescription(e.target.value)}
          />
          {errors.description && <p className="text-sm text-red-600" role="alert">{errors.description}</p>}
        </div>
      </div>
    </Modal>
  );
};

export default ProfileFormModal;
