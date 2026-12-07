import { useEffect, useState } from 'react';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import Checkbox from '../../../../components/common/Checkbox/Checkbox';
import Spinner from '../../../../components/common/Spinner/Spinner';
import { RadioGroup } from '../../../../components/common/Radio';
import { useToast, useErrorToast } from '../../../../components/common/Toast';

// Same bounds as backend models/CompanySettings.js.
const LENGTH_MIN = 1;
const LENGTH_MAX = 20;
const PREFIX_MAX = 10;

const FORMAT_OPTIONS = [
  { value: 'numeric', label: 'Numeric', description: 'Digits only, e.g. 0001' },
  { value: 'alphanumeric', label: 'Alphanumeric', description: 'Letters and digits, e.g. TM0001' },
];

const modeOptions = (noun, record) => [
  { value: 'auto', label: 'Generate automatically', description: `The next free number is assigned to each new ${record}.` },
  { value: 'manual', label: 'Type manually', description: `You enter the ${noun.toLowerCase()} for each new ${record}.` },
];

// The first number auto mode would give (same rule as billNumberService.buildBillNumber).
const previewOf = (s) => {
  const prefix = s.format === 'alphanumeric' ? s.prefix : '';
  const value = prefix + '1'.padStart(Math.max(Number(s.minLength) - prefix.length, 1), '0');
  return value.length > Number(s.maxLength) ? null : value;
};

const validate = (s) => {
  const errors = {};
  const min = Number(s.minLength);
  const max = Number(s.maxLength);
  if (!Number.isInteger(min) || min < LENGTH_MIN || min > LENGTH_MAX) errors.minLength = `Enter a whole number from ${LENGTH_MIN} to ${LENGTH_MAX}.`;
  if (!Number.isInteger(max) || max < LENGTH_MIN || max > LENGTH_MAX) errors.maxLength = `Enter a whole number from ${LENGTH_MIN} to ${LENGTH_MAX}.`;
  else if (!errors.minLength && max < min) errors.maxLength = 'Maximum length cannot be less than the minimum length.';
  if (s.format === 'alphanumeric' && s.prefix) {
    if (!/^[A-Z0-9]+$/.test(s.prefix)) errors.prefix = 'Only letters and digits.';
    else if (!errors.maxLength && s.prefix.length >= max) errors.prefix = 'The prefix must be shorter than the maximum length.';
  }
  return errors;
};

/**
 * Company Settings for a numbered record (Bill Number, Order Number):
 * numeric / alphanumeric, auto / manual, min / max length, and
 * (alphanumeric only) prefix and - / characters. New rules apply to new
 * records and edited numbers only.
 *
 * @param {string} props.noun - 'Bill number' / 'Order number'
 * @param {string} props.record - what gets the numbers: 'customer' / 'order'
 * @param {string} props.idPrefix - unique per card on the page
 * @param {(signal) => Promise<{ settings }>} props.load
 * @param {(settings) => Promise<{ settings }>} props.save
 * @param {string} [props.deletedNote] - what happens to a deleted record's number
 * @param {boolean} [props.readOnly] - view only (the user may not edit Company Settings)
 */
const NumberSettingsCard = ({ noun, record, idPrefix, load, save, deletedNote = '', readOnly = false }) => {
  const lowerNoun = noun.toLowerCase();
  const toast = useToast();
  const toastErrors = useErrorToast();
  const [settings, setSettings] = useState(null);
  const [saved, setSaved] = useState(null);
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((result) => {
        setSettings(result.settings);
        setSaved(result.settings);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setLoadError(err.message || `Could not load ${lowerNoun} settings.`);
      });
    return () => controller.abort();
  }, [load, lowerNoun]);

  if (loadError) return <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{loadError}</p>;
  if (!settings) return <div className="flex justify-center py-10"><Spinner /></div>;

  const setField = (key, value) => {
    setSettings((prev) => {
      const next = { ...prev, [key]: value };
      // Prefix and - / exist for alphanumeric only.
      if (next.format === 'numeric') {
        next.prefix = '';
        next.allowSpecialCharacters = false;
      }
      return next;
    });
    if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const isDirty = JSON.stringify(settings) !== JSON.stringify(saved);
  const preview = previewOf(settings);
  const isAlphanumeric = settings.format === 'alphanumeric';

  const handleSubmit = async (event) => {
    event.preventDefault();
    const clientErrors = validate(settings);
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      toastErrors(clientErrors);
      return;
    }
    setSaving(true);
    try {
      const result = await save({
        ...settings,
        minLength: Number(settings.minLength),
        maxLength: Number(settings.maxLength),
      });
      setSettings(result.settings);
      setSaved(result.settings);
      toast.success(`${noun} settings saved.`);
    } catch (err) {
      const fieldErrors = {};
      (err.errors || []).forEach((e) => {
        if (e.field && !fieldErrors[e.field]) fieldErrors[e.field] = e.message;
      });
      setErrors(fieldErrors);
      toastErrors(fieldErrors, err.message || 'Could not save the settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      {readOnly && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">You can view these settings but not change them.</p>
      )}
      {/* A disabled fieldset disables every field inside it. */}
      <fieldset disabled={readOnly} className="space-y-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <RadioGroup
            label={`${noun} type`}
            name={`${idPrefix}-format`}
            options={FORMAT_OPTIONS}
            value={settings.format}
            onChange={(value) => setField('format', value)}
          />
          <RadioGroup
            label={`${noun} entry`}
            name={`${idPrefix}-mode`}
            options={modeOptions(noun, record)}
            value={settings.generationMode}
            onChange={(value) => setField('generationMode', value)}
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <InputField
            label="Minimum length"
            type="number"
            name="minLength"
            id={`${idPrefix}-min-length`}
            min={LENGTH_MIN}
            max={LENGTH_MAX}
            value={String(settings.minLength)}
            error={errors.minLength}
            onChange={(e) => setField('minLength', e.target.value)}
          />
          <InputField
            label="Maximum length"
            type="number"
            name="maxLength"
            id={`${idPrefix}-max-length`}
            min={LENGTH_MIN}
            max={LENGTH_MAX}
            value={String(settings.maxLength)}
            error={errors.maxLength}
            onChange={(e) => setField('maxLength', e.target.value)}
          />
          {isAlphanumeric && (
            <InputField
              label="Prefix (optional)"
              name="prefix"
              id={`${idPrefix}-prefix`}
              placeholder="e.g. TM"
              maxLength={PREFIX_MAX}
              autoComplete="off"
              value={settings.prefix}
              error={errors.prefix}
              onChange={(e) => setField('prefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            />
          )}
        </div>

        {isAlphanumeric && (
          <Checkbox
            id={`${idPrefix}-allow-special`}
            name="allowSpecialCharacters"
            label={`Allow - and / in ${lowerNoun}s`}
            description={`For ${lowerNoun}s like A-102 or 2025/15 typed by you.`}
            checked={!!settings.allowSpecialCharacters}
            onChange={(e) => setField('allowSpecialCharacters', e.target.checked)}
          />
        )}

        <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700">
          {settings.generationMode === 'auto' ? (
            preview
              ? <>First automatic {lowerNoun} with these settings: <span className="font-mono font-semibold">{preview}</span></>
              : <span className="text-red-600">The prefix leaves no room for the number - raise the maximum length.</span>
          ) : (
            <>You will type the {lowerNoun} for every new {record}.</>
          )}
          <p className="mt-1 text-xs text-gray-500">
            Changes apply to new {record}s and edited {lowerNoun}s only. Existing {lowerNoun}s stay as they are.
            {deletedNote && <> {deletedNote}</>}
          </p>
        </div>

      </fieldset>

      {!readOnly && (
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => { setSettings(saved); setErrors({}); }} disabled={!isDirty || saving}>
            Reset
          </Button>
          <Button type="submit" loading={saving} loadingText="Saving…" disabled={!isDirty}>
            Save
          </Button>
        </div>
      )}
    </form>
  );
};

export default NumberSettingsCard;
