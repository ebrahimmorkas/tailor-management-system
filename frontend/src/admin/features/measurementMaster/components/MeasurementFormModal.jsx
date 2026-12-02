import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';

export const MEASUREMENT_NAME_MAX_LENGTH = 100;

/**
 * Create / rename a measurement. The backend sanitizes and validates again;
 * this only catches the obvious mistakes before a round trip.
 *
 * @param {boolean} props.isOpen
 * @param {Object|null} props.measurement - the one being edited, or null to create
 * @param {(name: string) => Promise<{ success: boolean, message?: string }>} props.onSubmit
 * @param {Function} props.onClose
 */
const MeasurementFormModal = ({ isOpen, measurement, onSubmit, onClose }) => {
  const [name, setName] = useState(measurement?.name || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const isEdit = !!measurement;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      setError('Measurement name is required.');
      return;
    }
    if (trimmed.length > MEASUREMENT_NAME_MAX_LENGTH) {
      setError(`Measurement name must be at most ${MEASUREMENT_NAME_MAX_LENGTH} characters long.`);
      return;
    }
    if (isEdit && trimmed === measurement.name) {
      onClose();
      return;
    }
    setSaving(true);
    const result = await onSubmit(trimmed);
    setSaving(false);
    if (!result.success) setError(result.message || 'Could not save the measurement.');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : onClose}
      title={isEdit ? 'Edit measurement' : 'Add measurement'}
      size="sm"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="measurement-form" loading={saving} loadingText="Saving…">
            {isEdit ? 'Save' : 'Add'}
          </Button>
        </div>
      )}
    >
      <form id="measurement-form" onSubmit={handleSubmit} noValidate>
        <InputField
          label="Measurement name"
          name="name"
          id="measurement-name"
          placeholder="e.g. Chest"
          value={name}
          maxLength={MEASUREMENT_NAME_MAX_LENGTH}
          required
          autoFocus
          autoComplete="off"
          error={error}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError('');
          }}
        />
      </form>
    </Modal>
  );
};

export default MeasurementFormModal;
