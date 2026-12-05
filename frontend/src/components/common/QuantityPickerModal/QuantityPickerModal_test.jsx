import { useState } from 'react';
import QuantityPickerModal from './QuantityPickerModal';
import Button from '../Buttons/Button';
import Badge from '../Badge/Badge';

const ITEMS = [
  { _id: 'a', code: 'EMB-01', name: 'Zari work', description: 'Gold thread on the collar and cuffs' },
  { _id: 'b', code: 'EMB-02', name: 'Chikan', description: 'White-on-white hand embroidery' },
  { _id: 'c', code: 'EMB-03', name: 'Mirror work', description: '' },
];

/** Demo page for QuantityPickerModal (shown at /dev/components). */
const QuantityPickerModalTest = () => {
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState([{ id: 'a', quantity: '3' }]);
  const byId = new Map(ITEMS.map((item) => [item._id, item]));

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">QuantityPickerModal</h1>
          <p className="text-sm text-gray-600">Choose items and how many of 5 pieces use each (the total cannot pass 5).</p>
        </div>
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {picks.length === 0 && <span className="text-sm text-gray-500">Nothing chosen.</span>}
            {picks.map((pick) => (
              <Badge key={pick.id} variant="blue" shape="pill" onRemove={() => setPicks((p) => p.filter((x) => x.id !== pick.id))} removeLabel="Remove">
                {byId.get(pick.id)?.code} · {byId.get(pick.id)?.name} × {pick.quantity}
              </Badge>
            ))}
          </div>
          <Button onClick={() => setOpen(true)}>Choose embroidery</Button>
        </section>
      </div>
      {open && (
        <QuantityPickerModal
          isOpen
          id="demo-picker"
          title="Embroidery for Measurement 1"
          description="Tick each embroidery and enter on how many of the 5 pieces it goes."
          items={ITEMS}
          value={picks}
          maxTotal={5}
          maxItems={20}
          quantityLabel="Pieces"
          itemNoun="embroidery"
          onSave={(next) => { setPicks(next); setOpen(false); }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
};

export default QuantityPickerModalTest;
