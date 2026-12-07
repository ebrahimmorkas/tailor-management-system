import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import InputField from '../../../../components/common/InputField/InputField';
import { useErrorToast } from '../../../../components/common/Toast';
import { formatNumber } from '../../../../utils/number';
import { pickedDayToIso } from '../../../../utils/date';
import * as stockApi from '../api/fabricStockApi';
import EntryDetailsFields from './EntryDetailsFields';
import BeforeAfter from './BeforeAfter';

const ROLLS_MAX = 500;

/**
 * Increase: bring in N FULL rolls of one of the vendor's roll sizes.
 * @param {Object} props.fabric - the stock row ({ _id, name, code, totalMeters, totalRolls })
 * @param {number[]} props.rollSizes - sizes that can be brought in
 * @param {Array<{ value, label }>} props.reasons
 * @param {number|null} props.lowStockThreshold
 * @param {boolean} [props.canOpenCompanySettings]
 * @param {(message: string) => void} props.onDone - saved
 * @param {Function} props.onClose
 */
const IncreaseStockModal = ({ fabric, rollSizes, reasons, lowStockThreshold, canOpenCompanySettings = false, onDone, onClose }) => {
  const toastErrors = useErrorToast();
  const [rollSize, setRollSize] = useState(rollSizes.length === 1 ? String(rollSizes[0]) : '');
  const [rolls, setRolls] = useState('');
  const [details, setDetails] = useState({ reason: 'purchase', date: null, note: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const sizeOptions = useMemo(() => rollSizes.map((size) => ({ value: String(size), label: `${formatNumber(size)} m` })), [rollSizes]);
  const count = rolls === '' ? 0 : Number(rolls);
  const added = rollSize ? Math.round(Number(rollSize) * count * 100) / 100 : 0;
  const before = { meters: fabric.totalMeters ?? 0, rolls: fabric.totalRolls ?? 0 };
  const after = { meters: Math.round((before.meters + added) * 100) / 100, rolls: before.rolls + count };

  const validate = () => {
    const found = {};
    if (!rollSize) found.rollSize = 'Pick a roll size.';
    if (!rolls) found.rolls = 'Enter how many rolls came in.';
    else if (count < 1) found.rolls = 'At least 1 roll.';
    else if (count > ROLLS_MAX) found.rolls = `At most ${ROLLS_MAX} rolls in one entry.`;
    if (!details.reason) found.reason = 'Pick a reason.';
    return found;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) {
      toastErrors(found);
      return;
    }
    setSaving(true);
    try {
      await stockApi.increaseStock(fabric._id, {
        rollSize: Number(rollSize),
        rolls: count,
        reason: details.reason,
        note: details.note.trim(),
        entryDate: pickedDayToIso(details.date),
      });
      onDone(`${count} ${count === 1 ? 'roll' : 'rolls'} of ${formatNumber(Number(rollSize))} m added to "${fabric.name}".`);
    } catch (err) {
      const fieldErrors = Object.fromEntries((err.errors || []).map((e) => [e.field === 'entryDate' ? 'date' : e.field, e.message]));
      setErrors({ ...fieldErrors, form: Object.keys(fieldErrors).length ? '' : (err.message || 'Could not add the stock.') });
      toastErrors(fieldErrors, err.message || 'Could not add the stock.');
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onClose}
      title="Increase stock"
      size="lg"
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="increase-stock-form" loading={saving} loadingText="Saving…" disabled={rollSizes.length === 0}>Add stock</Button>
        </div>
      )}
    >
      <form id="increase-stock-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        <p className="text-sm text-gray-600"><span className="font-semibold text-gray-900">{fabric.name}</span> <span className="font-mono text-xs text-gray-500">{fabric.code}</span></p>
        {errors.form && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errors.form}</p>}
        {rollSizes.length === 0 ? (
          <div className="rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-800">
            Add roll sizes in Company Settings first.
            {canOpenCompanySettings && <> <Link to="/admin/company-settings" className="font-medium text-blue-700 underline">Open Company Settings</Link></>}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Dropdown
                id="increase-roll-size"
                label="Roll size"
                required
                options={sizeOptions}
                value={rollSize}
                placeholder="Select size"
                disabled={saving}
                error={errors.rollSize}
                onChange={(value) => { setRollSize(value ? String(value) : ''); setErrors((prev) => ({ ...prev, rollSize: '' })); }}
              />
              <InputField
                label="Number of rolls"
                name="rolls"
                id="increase-rolls"
                inputMode="numeric"
                placeholder="e.g. 10"
                required
                autoComplete="off"
                value={rolls}
                disabled={saving}
                error={errors.rolls}
                onChange={(e) => { setRolls(e.target.value.replace(/\D/g, '').slice(0, 3)); setErrors((prev) => ({ ...prev, rolls: '' })); }}
              />
            </div>
            <p className="-mt-2 text-xs text-gray-500">Each roll is added full and numbered, so you can cut meters from it later.</p>
            <EntryDetailsFields idPrefix="increase" reasons={reasons} value={details} onChange={setDetails} errors={errors} disabled={saving} />
            <BeforeAfter before={before} after={after} lowStockThreshold={lowStockThreshold} />
          </>
        )}
      </form>
    </Modal>
  );
};

export default IncreaseStockModal;
