import { useState } from 'react';
import ConfirmDialog from './ConfirmDialog';
import Button from '../Buttons/Button';

/** Demo page for ConfirmDialog (shown at /dev/components). */
const ConfirmDialogTest = () => {
  const [open, setOpen] = useState(null);
  const [loading, setLoading] = useState(false);
  const [log, setLog] = useState('');

  const confirmSlow = () => {
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setOpen(null);
      setLog('Confirmed after a 1.5s save.');
    }, 1500);
  };

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">ConfirmDialog</h1>
          <p className="text-sm text-gray-600">An "are you sure?" dialog built on Modal.</p>
        </div>
        <section className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-wrap gap-3">
          <Button onClick={() => setOpen('primary')}>Primary confirm</Button>
          <Button variant="danger" onClick={() => setOpen('danger')}>Danger confirm</Button>
          <Button variant="outline" onClick={() => setOpen('slow')}>Confirm with loading</Button>
        </section>
        {log && <p className="text-sm text-gray-700">{log}</p>}
      </div>

      <ConfirmDialog
        isOpen={open === 'primary'}
        title="Apply changes?"
        message="The new settings will be used from now on."
        onConfirm={() => { setOpen(null); setLog('Primary confirmed.'); }}
        onCancel={() => { setOpen(null); setLog('Cancelled.'); }}
      />
      <ConfirmDialog
        isOpen={open === 'danger'}
        title="Remove Kurta?"
        message="The measurements entered for Kurta will be discarded."
        confirmLabel="Remove"
        variant="danger"
        onConfirm={() => { setOpen(null); setLog('Removed.'); }}
        onCancel={() => { setOpen(null); setLog('Cancelled.'); }}
      />
      <ConfirmDialog
        isOpen={open === 'slow'}
        title="Save now?"
        message="Shows the loading state while the confirm action runs."
        confirmLabel="Save"
        loading={loading}
        onConfirm={confirmSlow}
        onCancel={() => setOpen(null)}
      />
    </div>
  );
};

export default ConfirmDialogTest;
