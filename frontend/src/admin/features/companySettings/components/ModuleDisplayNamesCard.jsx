import { useEffect, useState } from 'react';
import * as companySettingsApi from '../api/companySettingsApi';
import Card from '../../../../components/common/Card/Card';
import Button from '../../../../components/common/Buttons/Button';
import InputField from '../../../../components/common/InputField/InputField';
import Spinner from '../../../../components/common/Spinner/Spinner';
import { useToast, useErrorToast } from '../../../../components/common/Toast';

// Same limit as backend models/CompanySettings.js DISPLAY_NAME_MAX_LENGTH.
const DISPLAY_NAME_MAX_LENGTH = 50;

const cleanText = (value) => value.replace(/\s+/g, ' ').trim();

const toValues = (fields) => Object.fromEntries(fields.map(({ field, value }) => [field, value]));

/**
 * Company Settings > Display names: what a module's records are called on
 * your screens (e.g. the "Embroidery" field of an order). The fields come
 * from the server - only those of modules the vendor has fully switched on -
 * so the whole card is hidden when there are none, and a new module needs no
 * change here. A cleared name is refused.
 *
 * @param {boolean} [props.readOnly] - view only (the user may not edit Company Settings)
 */
const ModuleDisplayNamesCard = ({ readOnly = false }) => {
  const toast = useToast();
  const toastErrors = useErrorToast();
  const [fields, setFields] = useState(null);
  const [values, setValues] = useState({});
  const [saved, setSaved] = useState({});
  const [errors, setErrors] = useState({});
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    companySettingsApi
      .getModuleDisplayNames(controller.signal)
      .then((result) => {
        setFields(result.fields);
        setValues(toValues(result.fields));
        setSaved(toValues(result.fields));
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setLoadError(err.message || 'Could not load display names.');
      });
    return () => controller.abort();
  }, []);

  // Nothing this vendor can set: no card at all.
  if (fields && fields.length === 0) return null;

  const setField = (field, value) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: '' }));
  };

  const changedFields = (fields || []).filter(({ field }) => cleanText(values[field] || '') !== saved[field]);
  const isDirty = changedFields.length > 0;

  const validate = () => {
    const found = {};
    (fields || []).forEach(({ field, label }) => {
      const clean = cleanText(values[field] || '');
      if (!clean) found[field] = `${label} is required.`;
      else if (clean.length > DISPLAY_NAME_MAX_LENGTH) found[field] = `${label} must be at most ${DISPLAY_NAME_MAX_LENGTH} characters long.`;
    });
    return found;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const clientErrors = validate();
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      toastErrors(clientErrors);
      return;
    }
    setSaving(true);
    try {
      // Only what changed.
      const body = Object.fromEntries(changedFields.map(({ field }) => [field, cleanText(values[field])]));
      const result = await companySettingsApi.updateModuleDisplayNames(body);
      setFields(result.fields);
      setValues(toValues(result.fields));
      setSaved(toValues(result.fields));
      setErrors({});
      toast.success('Display names saved.');
    } catch (err) {
      const fieldErrors = {};
      (err.errors || []).forEach((e) => {
        if (e.field && !fieldErrors[e.field]) fieldErrors[e.field] = e.message;
      });
      setErrors(fieldErrors);
      toastErrors(fieldErrors, err.message || 'Could not save the display names.');
    } finally {
      setSaving(false);
    }
  };

  const resetField = (field, defaultValue) => setField(field, defaultValue);

  return (
    <Card
      title="Display names"
      subtitle="What these are called on your screens, for example on an order."
      variant="outlined"
    >
      {loadError ? (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{loadError}</p>
      ) : !fields ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-6">
          {readOnly && (
            <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">You can view these settings but not change them.</p>
          )}
          <fieldset disabled={readOnly} className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {fields.map(({ field, label, defaultValue }) => {
              const current = values[field] ?? '';
              const isDefault = cleanText(current) === defaultValue;
              return (
                <div key={field} className="min-w-0">
                  <InputField
                    label={label}
                    name={field}
                    id={`display-name-${field}`}
                    placeholder={`e.g. ${defaultValue}`}
                    value={current}
                    maxLength={DISPLAY_NAME_MAX_LENGTH}
                    required
                    autoComplete="off"
                    error={errors[field]}
                    onChange={(e) => setField(field, e.target.value)}
                  />
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-gray-500">
                    <span>Default: {defaultValue}</span>
                    {!readOnly && !isDefault && (
                      <button
                        type="button"
                        className="font-medium text-blue-600 hover:text-blue-800 focus:outline-none focus-visible:underline"
                        onClick={() => resetField(field, defaultValue)}
                      >
                        Use default
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </fieldset>

          {!readOnly && (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => { setValues(saved); setErrors({}); }} disabled={!isDirty || saving}>
                Reset
              </Button>
              <Button type="submit" loading={saving} loadingText="Saving…" disabled={!isDirty}>
                Save
              </Button>
            </div>
          )}
        </form>
      )}
    </Card>
  );
};

export default ModuleDisplayNamesCard;
