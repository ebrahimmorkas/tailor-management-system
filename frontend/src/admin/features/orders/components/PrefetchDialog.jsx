import { useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Checkbox from '../../../../components/common/Checkbox/Checkbox';
import Alert from '../../../../components/common/Alert/Alert';
import { formatZonedDate } from '../../../../utils/zonedDate';

/**
 * After the customer is picked: what to fill the order with. Saved
 * measurements and their notes are ticked; what the last order had
 * (clothes, fabric, designs) is asked. Prices always come from today's
 * masters - never from an older order.
 *
 * @param {Object} props.customerName
 * @param {number} props.profileCount - the customer's saved measurements
 * @param {{ orderNumber, orderDate, clothNames: string[] }|null} props.lastOrder
 * @param {{ fabrics: boolean, designs: boolean }} props.offer - which of those this vendor has
 * @param {boolean} props.hasClothes - clothes are already picked on the form
 * @param {(choices) => void} props.onApply
 * @param {Function} props.onSkip
 */
const PrefetchDialog = ({ customerName, profileCount, lastOrder, offer, hasClothes, onApply, onSkip }) => {
  const [choices, setChoices] = useState({
    measurements: profileCount > 0,
    notes: profileCount > 0,
    clothes: false,
    fabrics: false,
    designs: false,
  });
  const toggle = (key) => (e) => setChoices((prev) => ({ ...prev, [key]: e.target.checked }));
  const nothing = !Object.values(choices).some(Boolean);

  return (
    <Modal
      isOpen
      onClose={onSkip}
      title={`Fill the order for ${customerName}?`}
      size="md"
      footer={(
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={onSkip}>Start empty</Button>
          <Button onClick={() => onApply(choices)} disabled={nothing}>Fill the order</Button>
        </div>
      )}
    >
      <div className="space-y-4">
        {profileCount > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-gray-800">Saved measurements ({profileCount})</p>
            <Checkbox id="prefetch-measurements" checked={choices.measurements} onChange={toggle('measurements')} label="Measurements" description="Each cloth and sub type gets the customer's saved values as it is added." />
            <Checkbox id="prefetch-notes" checked={choices.notes} onChange={toggle('notes')} label="Description / notes" description="The notes kept with those measurements." />
          </div>
        )}
        {lastOrder && (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-gray-800">
              From the last order <span className="font-mono font-normal text-gray-600">{lastOrder.orderNumber}</span>
              <span className="font-normal text-gray-500"> · {formatZonedDate(lastOrder.orderDate)}</span>
            </p>
            <Checkbox
              id="prefetch-clothes"
              checked={choices.clothes}
              onChange={toggle('clothes')}
              label="Clothes and sub types"
              description={`${lastOrder.clothNames.join(', ')}${hasClothes ? ' - added to the clothes already picked' : ''}, with the same quantities.`}
            />
            {offer.fabrics && <Checkbox id="prefetch-fabrics" checked={choices.fabrics} onChange={toggle('fabrics')} label="Fabric" description="The same fabric and meters for one piece (rolls are picked again)." />}
            {offer.designs && <Checkbox id="prefetch-designs" checked={choices.designs} onChange={toggle('designs')} label="Embroidery / Makkhi" description="The same designs on the same pieces." />}
          </div>
        )}
        <Alert variant="info">Prices are never copied - every price is today&apos;s price from the masters.</Alert>
      </div>
    </Modal>
  );
};

export default PrefetchDialog;
