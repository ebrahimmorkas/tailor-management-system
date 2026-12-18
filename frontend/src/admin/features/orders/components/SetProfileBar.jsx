import { memo } from 'react';
import Checkbox from '../../../../components/common/Checkbox/Checkbox';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import Button from '../../../../components/common/Buttons/Button';

/**
 * Above a measurement set: which of the customer's saved measurements it
 * uses (several allowed: pick one), "use Kurta A's" when this sub type has
 * none yet, and whether this order's values are saved back.
 *
 * @param {string} props.idPrefix
 * @param {Array} props.own - saved measurements for this sub type
 * @param {Array<{ profile, label }>} props.siblings - other sub types' ones to offer
 * @param {string|null} props.profileId - the one linked
 * @param {boolean} props.multiple - several per sub type allowed (names shown)
 * @param {boolean} props.canSave - the user may save measurements
 * @param {boolean} props.save - the save box
 * @param {string} props.saveHint
 * @param {(profile) => void} props.onUse
 * @param {(checked: boolean) => void} props.onSaveChange
 */
const SetProfileBar = ({ idPrefix, own, siblings, profileId, multiple, canSave, save, saveHint, onUse, onSaveChange }) => {
  const linked = own.find((p) => p._id === profileId) || siblings.find((s) => s.profile._id === profileId)?.profile || null;
  return (
    <div className="space-y-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-indigo-900">
          {linked
            ? <>Filled from saved measurements{multiple ? <> <span className="font-semibold">“{linked.name}”</span></> : ''}.</>
            : own.length ? 'The customer has saved measurements for this.' : 'No saved measurements for this yet.'}
        </p>
        {multiple && own.length > 0 && (
          <div className="w-full sm:w-60">
            <Dropdown
              id={`${idPrefix}-profile`}
              size="sm"
              options={own.map((p) => ({ value: p._id, label: p.name }))}
              value={linked && own.includes(linked) ? linked._id : ''}
              onChange={(id) => {
                const profile = own.find((p) => p._id === id);
                if (profile) onUse(profile);
              }}
              placeholder="Use saved measurements…"
            />
          </div>
        )}
        {!multiple && own.length > 0 && !linked && (
          <Button size="xs" variant="outline" onClick={() => onUse(own[0])}>Use saved measurements</Button>
        )}
      </div>
      {own.length === 0 && siblings.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {siblings.map(({ profile, label }) => (
            <Button key={profile._id} size="xs" variant="outline" onClick={() => onUse(profile)}>Use {label}&apos;s measurements</Button>
          ))}
        </div>
      )}
      {canSave && (
        <Checkbox
          id={`${idPrefix}-save-profile`}
          size="sm"
          checked={save}
          onChange={(e) => onSaveChange(e.target.checked)}
          label="Save these to the customer's measurements"
          description={saveHint}
        />
      )}
    </div>
  );
};

export default memo(SetProfileBar);
