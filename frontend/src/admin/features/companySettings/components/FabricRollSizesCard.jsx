import { useEffect, useState } from 'react';
import * as companySettingsApi from '../api/companySettingsApi';
import Card from '../../../../components/common/Card/Card';
import Button from '../../../../components/common/Buttons/Button';
import NumberTagsInput from '../../../../components/common/NumberTagsInput';
import Spinner from '../../../../components/common/Spinner/Spinner';
import { useToast, useErrorToast } from '../../../../components/common/Toast';
import { formatNumber } from '../../../../utils/number';

// Same rules as backend models/common/rollSize.js.
const ROLL_SIZE_MIN = 1;
const ROLL_SIZE_MAX = 1000000;
const ROLL_SIZES_HARD_MAX = 500;

const sameList = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * Company Settings > Fabric roll sizes: the meters per roll the vendor buys
 * fabric in (30, 45, 55.5, ...). Fabric Master stock rows pick from these.
 * Hidden when Fabric Master is not on for the vendor; view only when the
 * user may not edit Company Settings or Fabric Master is read-only for the
 * vendor.
 *
 * @param {boolean} [props.readOnly] - the user may not edit Company Settings
 */
const FabricRollSizesCard = ({ readOnly = false }) => {
  const toast = useToast();
  const toastErrors = useErrorToast();
  const [state, setState] = useState(null);
  const [sizes, setSizes] = useState([]);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    companySettingsApi
      .getFabricRollSizes(controller.signal)
      .then((result) => {
        setState(result);
        setSizes(result.rollSizes);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') setLoadError(err.message || 'Could not load fabric roll sizes.');
      });
    return () => controller.abort();
  }, []);

  // Fabric Master not on for this vendor: no card at all.
  if (state && !state.available) return null;

  const viewOnly = readOnly || (state && !state.canEdit);
  const saved = state?.rollSizes || [];
  const isDirty = !sameList(sizes, saved);
  const removed = saved.filter((size) => !sizes.includes(size));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await companySettingsApi.updateFabricRollSizes(sizes);
      setState(result);
      setSizes(result.rollSizes);
      setError('');
      toast.success('Fabric roll sizes saved.');
    } catch (err) {
      const message = (err.errors || [])[0]?.message || err.message || 'Could not save the fabric roll sizes.';
      setError(message);
      toastErrors({}, message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title="Fabric roll sizes"
      subtitle="The meters per roll you buy fabric in. Fabric stock is entered in these sizes."
      variant="outlined"
    >
      {loadError ? (
        <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{loadError}</p>
      ) : !state ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {viewOnly && (
            <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">
              {readOnly ? 'You can view these settings but not change them.' : 'Fabric Master is read-only for your account, so its roll sizes cannot be changed.'}
            </p>
          )}
          <NumberTagsInput
            id="fabric-roll-sizes"
            label="Roll sizes"
            helperText={viewOnly ? '' : 'Type a size in meters and press Enter. Decimals are allowed (e.g. 27.5); several at once: 30, 45, 55.'}
            values={sizes}
            unit="m"
            min={ROLL_SIZE_MIN}
            max={ROLL_SIZE_MAX}
            decimals={2}
            maxItems={ROLL_SIZES_HARD_MAX}
            placeholder="e.g. 30"
            emptyText="No roll sizes yet."
            error={error}
            disabled={viewOnly || saving}
            onChange={(next) => {
              setSizes(next);
              if (error) setError('');
            }}
          />

          {removed.length > 0 && (
            <p className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800">
              Removing {removed.map((size) => `${formatNumber(size)} m`).join(', ')}: fabrics that already have stock in {removed.length === 1 ? 'this size' : 'these sizes'} keep it, but {removed.length === 1 ? 'it' : 'they'} can't be picked for new stock.
            </p>
          )}

          {!viewOnly && (
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" onClick={() => { setSizes(saved); setError(''); }} disabled={!isDirty || saving}>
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

export default FabricRollSizesCard;
