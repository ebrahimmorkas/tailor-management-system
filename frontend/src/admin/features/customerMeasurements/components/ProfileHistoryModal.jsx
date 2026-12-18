import { useEffect, useState } from 'react';
import Modal from '../../../../components/common/Modal/Modal';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import { formatZonedDateTime } from '../../../../utils/zonedDate';
import * as api from '../api/customerMeasurementsApi';

const ACTION_LABELS = {
  CREATED: 'Saved',
  UPDATED: 'Changed',
  SUB_TYPES_CHANGED: 'Sub types changed',
  RENAMED: 'Renamed',
  DELETED: 'Deleted',
};
const SOURCE_LABELS = { ORDER: 'From an order', MANUAL: 'By hand', MIGRATION: 'From the last order (first fill)' };
const SOURCE_BADGE = { ORDER: 'blue', MANUAL: 'gray', MIGRATION: 'purple' };

/**
 * Every change to one saved measurement, newest first: who, when, from where
 * (an order / by hand) and each value's old → new.
 *
 * @param {Object} props.profile - { _id, name, clothTypeName }
 * @param {Function} props.onClose
 */
const ProfileHistoryModal = ({ profile, onClose }) => {
  const [state, setState] = useState({ status: 'loading', history: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.getProfileHistory(profile._id, controller.signal)
      .then((data) => setState({ status: 'ready', history: data.history || [], error: '' }))
      .catch((err) => {
        if (err?.name !== 'AbortError') setState({ status: 'error', history: [], error: err.message || 'Could not load the history.' });
      });
    return () => controller.abort();
  }, [profile._id, reloadKey]);

  return (
    <Modal isOpen onClose={onClose} title={`History · ${profile.clothTypeName}`} size="lg">
      {state.status === 'loading' && <div className="flex justify-center py-10"><Spinner size="lg" /></div>}
      {state.status === 'error' && (
        <EmptyState
          size="sm"
          title="Could not load the history"
          description={state.error}
          action={<Button variant="outline" onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>}
        />
      )}
      {state.status === 'ready' && state.history.length === 0 && <EmptyState size="sm" title="No changes recorded yet" />}
      {state.status === 'ready' && state.history.length > 0 && (
        <ol className="space-y-3">
          {state.history.map((entry, index) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={index} className="rounded-lg border border-gray-200 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-gray-900">{ACTION_LABELS[entry.action] || entry.action}</span>
                <Badge size="sm" variant={SOURCE_BADGE[entry.source] || 'gray'}>
                  {SOURCE_LABELS[entry.source] || entry.source}{entry.orderNumber ? ` · ${entry.orderNumber}` : ''}
                </Badge>
              </div>
              <p className="text-xs text-gray-500">
                {formatZonedDateTime(entry.at)}{entry.byName ? ` · ${entry.byName}` : ''}
              </p>
              {entry.note && <p className="mt-1 text-sm text-gray-700">{entry.note}</p>}
              {entry.changes.length > 0 && (
                <ul className="mt-2 space-y-0.5 text-sm">
                  {entry.changes.map((change) => (
                    <li key={change.field} className="break-words">
                      <span className="text-gray-500">{change.field}: </span>
                      <span className="text-gray-400 line-through">{change.from ?? '—'}</span>
                      <span className="text-gray-400"> → </span>
                      <span className="font-medium text-gray-900">{change.to ?? '—'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
};

export default ProfileHistoryModal;
