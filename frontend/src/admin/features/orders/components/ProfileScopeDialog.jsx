import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';

const listNames = (names) => (names.length <= 1 ? names[0] || '' : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/**
 * Saving an order whose measurements changed where other sub types share
 * them (Kurta A and B the same): update them for all, or only this one.
 *
 * @param {Array<{ key, clothName, subTypeName, otherNames, setNumber }>} props.items - see listSharedChanges
 * @param {boolean} props.saving
 * @param {(scopes: { [key]: 'ALL'|'ONLY_THIS' }) => void} props.onConfirm
 * @param {Function} props.onCancel
 */
const ProfileScopeDialog = ({ items, saving, onConfirm, onCancel }) => {
  const [scopes, setScopes] = useState(() => Object.fromEntries(items.map((item) => [item.key, 'ALL'])));
  return (
    <Modal
      isOpen
      onClose={saving ? undefined : onCancel}
      title="Update the saved measurements for…"
      size="lg"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onCancel} disabled={saving}>Back to the order</Button>
          <Button onClick={() => onConfirm(scopes)} loading={saving} loadingText="Saving…">Save order</Button>
        </div>
      )}
    >
      <div className="space-y-3">
        <p className="text-sm text-gray-600">These measurements changed, and the customer&apos;s saved values are shared with other sub types.</p>
        {items.map((item) => (
          <div key={item.key} className="rounded-lg border border-gray-200 p-3">
            <p className="text-sm text-gray-800">
              <span className="font-semibold">{item.clothName} › {item.subTypeName}</span>
              {item.setNumber > 1 ? ` › Measurement ${item.setNumber}` : ''}
              <span className="text-gray-500"> - also used for {listNames(item.otherNames)}</span>
            </p>
            <div className="mt-2">
              <SegmentedControl
                ariaLabel={`Update for ${item.subTypeName}`}
                fullWidth
                options={[
                  { value: 'ALL', label: `${item.subTypeName} and ${listNames(item.otherNames)}` },
                  { value: 'ONLY_THIS', label: `Only ${item.subTypeName}` },
                ]}
                value={scopes[item.key]}
                onChange={(value) => setScopes((prev) => ({ ...prev, [item.key]: value }))}
              />
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
};

export default ProfileScopeDialog;
