import { useState } from 'react';
import ReadOnlyField from './ReadOnlyField';
import InputField from '../InputField/InputField';

/** Demo page for ReadOnlyField (shown at /dev/components). */
const ReadOnlyFieldTest = () => {
  const [quantity, setQuantity] = useState('2');
  const [price, setPrice] = useState('450');
  const amount = (Number(quantity) || 0) * (Number(price) || 0);

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">ReadOnlyField</h1>
          <p className="text-sm text-gray-600">A calculated value that lines up with inputs but cannot be edited.</p>
        </div>
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <InputField id="rof-qty" label="Quantity" value={quantity} onChange={(e) => setQuantity(e.target.value.replace(/\D/g, ''))} className="w-full min-w-0" />
            <InputField id="rof-price" label="Price for one" value={price} onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ''))} className="w-full min-w-0" />
            <ReadOnlyField id="rof-amount" label="Amount" value={amount} hint={`${quantity || 0} × ${price || 0}`} />
            <ReadOnlyField id="rof-total" label="Grand total" value={amount} emphasis />
          </div>
        </section>
      </div>
    </div>
  );
};

export default ReadOnlyFieldTest;
