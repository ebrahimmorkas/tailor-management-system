import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import PrecedenceInput, { precedenceError } from '../../../../components/common/PrecedenceInput';

export const MEASUREMENT_NAME_MAX_LENGTH = 100;

/**
 * Create / edit a measurement: name + position (precedence). The backend
 * sanitizes and validates again; this only catches the obvious mistakes
 * before a round trip.
 *
 * @param {boolean} props.isOpen
 * @param {Object|null} props.measurement - the one being edited, or null to create
 * @param {number} props.total - measurements in the list now (for the position hint)
 * @param {(values: { name: string, precedence: string }) => Promise<{ success: boolean, message?: string, fieldErrors?: Object }>} props.onSubmit
 * @param {boolean} [props.canSetPosition] - false = no position field (the user may not reorder;
 *   a new record goes last, an edited one keeps its place)
 * @param {Function} props.onClose
 */
const MeasurementFormModal = ({ isOpen, measurement, total, canSetPosition = true, onSubmit, onClose }) => {
  const [name, setName] = useState(measurement?.name || '');
  const [precedence, setPrecedence] = useState(measurement ? String(measurement.precedence ?? '') : '');
  const [error, setError] = useState('');
  const [positionError, setPositionError] = useState('');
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
    const positionProblem = precedenceError(precedence) || (isEdit && precedence === '' ? 'Position is required.' : '');
    if (positionProblem) {
      setPositionError(positionProblem);
      return;
    }
    const unchangedPosition = isEdit && Number(precedence) === measurement.precedence;
    if (isEdit && trimmed === measurement.name && unchangedPosition) {
      onClose();
      return;
    }
    setSaving(true);
    // Edit: only send a changed position (missing = keep its place).
    const result = await onSubmit({ name: trimmed, precedence: unchangedPosition ? '' : precedence });
    setSaving(false);
    if (!result.success) {
      const fieldErrors = result.fieldErrors || {};
      if (fieldErrors.precedence) setPositionError(fieldErrors.precedence);
      if (fieldErrors.name) setError(fieldErrors.name);
      else if (!fieldErrors.precedence) setError(result.message || 'Could not save the measurement.');
    }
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
      <form id="measurement-form" onSubmit={handleSubmit} noValidate className="space-y-4">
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
        {canSetPosition && (
          <PrecedenceInput
            id="measurement-precedence"
            value={precedence}
            isEdit={isEdit}
            total={total}
            error={positionError}
            onChange={(value) => {
              setPrecedence(value);
              if (positionError) setPositionError('');
            }}
          />
        )}
      </form>
    </Modal>
  );
};

export default MeasurementFormModal;
