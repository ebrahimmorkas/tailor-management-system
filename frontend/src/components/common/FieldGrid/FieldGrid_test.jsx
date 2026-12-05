import { useCallback, useState } from 'react';
import FieldGrid from './FieldGrid';

const FIELDS = [
  { key: 'chest', label: 'Chest', placeholder: 'CH' },
  { key: 'waist', label: 'Waist', placeholder: 'WA' },
  { key: 'sleeve', label: 'Sleeve', placeholder: 'SL' },
  { key: 'length', label: 'Length', placeholder: 'LE' },
  { key: 'shoulder', label: 'Shoulder', placeholder: 'SH' },
  { key: 'neck', label: 'Neck', placeholder: 'NE' },
];

/** Demo page for FieldGrid (shown at /dev/components). */
const FieldGridTest = () => {
  const [values, setValues] = useState({ chest: '38', sleeve: '24½' });
  const onChange = useCallback((key, value) => setValues((prev) => ({ ...prev, [key]: value })), []);

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">FieldGrid</h1>
          <p className="text-sm text-gray-600">A responsive grid of labelled text inputs built from a field list.</p>
        </div>
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <h2 className="font-semibold text-gray-900">Measurements (max 50 characters)</h2>
          <FieldGrid idPrefix="demo" fields={FIELDS} values={values} onChange={onChange} maxLength={50} errors={{ neck: 'Example error' }} />
          <pre className="rounded-lg bg-gray-900 p-3 text-xs text-gray-100 overflow-x-auto">{JSON.stringify(values, null, 2)}</pre>
        </section>
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <h2 className="font-semibold text-gray-900">Disabled</h2>
          <FieldGrid idPrefix="demo-disabled" fields={FIELDS.slice(0, 3)} values={values} onChange={onChange} disabled />
        </section>
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 space-y-4">
          <h2 className="font-semibold text-gray-900">No fields</h2>
          <FieldGrid idPrefix="demo-empty" fields={[]} values={{}} onChange={onChange} emptyText="Nothing to fill in." />
        </section>
      </div>
    </div>
  );
};

export default FieldGridTest;
