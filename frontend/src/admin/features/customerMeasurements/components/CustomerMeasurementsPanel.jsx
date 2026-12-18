import { useCallback, useEffect, useMemo, useState } from 'react';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import ConfirmDialog from '../../../../components/common/ConfirmDialog/ConfirmDialog';
import Tooltip from '../../../../components/common/Tooltip/Tooltip';
import { EditIcon, DeleteIcon, HistoryIcon } from '../../../../components/common/tables/actionIcons';
import { useToast } from '../../../../components/common/Toast';
import { formatZonedDate } from '../../../../utils/zonedDate';
import * as api from '../api/customerMeasurementsApi';
import ProfileFormModal from './ProfileFormModal';
import ProfileHistoryModal from './ProfileHistoryModal';
import { subTypeNamesOf, profileTitle } from '../utils/profiles';

const IconAction = ({ label, onClick, children }) => (
  <Tooltip content={label} portal>
    <Button variant="ghost" size="xs" isIconOnly ariaLabel={label} onClick={onClick}>{children}</Button>
  </Tooltip>
);

// One saved measurement: who / which sub types, the values and notes.
const ProfileCard = ({ profile, multiple, subTypeNameById, canEdit, canDelete, onEdit, onDelete, onHistory }) => {
  const subTypes = subTypeNamesOf(profile, subTypeNameById);
  return (
    <article className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-gray-900">{profileTitle(profile, multiple)}</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {subTypes
              ? subTypes.split(', ').map((name) => <Badge key={name} size="sm" variant="blue">{name}</Badge>)
              : <Badge size="sm" variant="gray">No sub type</Badge>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <IconAction label="History" onClick={() => onHistory(profile)}><HistoryIcon /></IconAction>
          {canEdit && <IconAction label="Edit" onClick={() => onEdit(profile)}><EditIcon /></IconAction>}
          {canDelete && <IconAction label="Delete" onClick={() => onDelete(profile)}><DeleteIcon /></IconAction>}
        </div>
      </div>
      {profile.measurements.length > 0 ? (
        <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {profile.measurements.map((m) => (
            <div key={m.measurementId} className="rounded-lg bg-gray-50 px-2.5 py-1.5">
              <dt className="truncate text-xs text-gray-500" title={m.name}>{m.name}</dt>
              <dd className="break-words font-semibold text-gray-900">{m.value}</dd>
            </div>
          ))}
        </dl>
      ) : <p className="mt-3 text-sm text-gray-500">No measurement values.</p>}
      {profile.description && <p className="mt-2 whitespace-pre-line break-words text-sm text-gray-700">{profile.description}</p>}
      <p className="mt-2 text-xs text-gray-500">
        Updated {formatZonedDate(profile.updatedAt)}{profile.lastOrderNumber ? ` · last from order ${profile.lastOrderNumber}` : ''}
      </p>
    </article>
  );
};

/**
 * Every saved measurement of one customer, cloth by cloth, with add / change
 * / delete / history. Used by the Customer Measurements page and the
 * Customers page.
 *
 * @param {Object} props.formData - getFormData result
 * @param {string} props.customerId
 * @param {{ create: boolean, edit: boolean, delete: boolean }} props.can - what the user may do (write already allowed)
 */
const CustomerMeasurementsPanel = ({ formData, customerId, can }) => {
  const toast = useToast();
  const [state, setState] = useState({ status: 'loading', profiles: [], error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState(null);
  const [history, setHistory] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const { multiple } = formData.access;

  useEffect(() => {
    const controller = new AbortController();
    api.getCustomerProfiles(customerId, controller.signal)
      .then((data) => setState({ status: 'ready', profiles: data.profiles || [], error: '' }))
      .catch((err) => {
        if (err?.name !== 'AbortError') setState({ status: 'error', profiles: [], error: err.message || 'Could not load the measurements.' });
      });
    return () => controller.abort();
  }, [customerId, reloadKey]);

  const subTypeNameById = useMemo(
    () => new Map(formData.clothTypes.flatMap((t) => t.subTypes.map((s) => [s._id, s.name]))),
    [formData.clothTypes],
  );
  // Cloth by cloth, in Types of Clothes order (a cloth no longer active last).
  const groups = useMemo(() => {
    const order = new Map(formData.clothTypes.map((t, i) => [t._id, i]));
    const byCloth = new Map();
    state.profiles.forEach((p) => {
      if (!byCloth.has(p.clothTypeId)) byCloth.set(p.clothTypeId, { clothTypeId: p.clothTypeId, name: p.clothTypeName, profiles: [] });
      byCloth.get(p.clothTypeId).profiles.push(p);
    });
    return [...byCloth.values()].sort((a, b) => (order.get(a.clothTypeId) ?? 1e9) - (order.get(b.clothTypeId) ?? 1e9));
  }, [state.profiles, formData.clothTypes]);

  const confirmDelete = async () => {
    setBusy(true);
    try {
      const result = await api.deleteProfile(deleting._id);
      toast.success(result?.message || 'Deleted.');
      setDeleting(null);
      reload();
    } catch (err) {
      toast.error(err.message || 'Could not delete.');
    } finally {
      setBusy(false);
    }
  };

  if (state.status === 'loading') return <div className="flex justify-center py-10"><Spinner size="lg" /></div>;
  if (state.status === 'error') {
    return <EmptyState size="sm" title="Could not load the measurements" description={state.error} action={<Button variant="outline" onClick={reload}>Try again</Button>} />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-600">
          {state.profiles.length === 0
            ? 'No saved measurements yet. They are also saved from this customer\'s orders.'
            : `${state.profiles.length} saved measurement${state.profiles.length === 1 ? '' : 's'}. Orders fill from these and keep them up to date.`}
        </p>
        {can.create && <Button size="sm" onClick={() => setEditing({ profile: null })}>Add measurements</Button>}
      </div>

      {groups.map((group) => (
        <section key={group.clothTypeId} className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-gray-900">{group.name}</h3>
            {can.create && (multiple || formData.clothTypes.find((t) => t._id === group.clothTypeId)?.subTypes.length > 0) && (
              <button type="button" className="text-sm font-medium text-blue-600 hover:underline" onClick={() => setEditing({ profile: null, clothTypeId: group.clothTypeId })}>
                + Add for {group.name}
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {group.profiles.map((profile) => (
              <ProfileCard
                key={profile._id}
                profile={profile}
                multiple={multiple}
                subTypeNameById={subTypeNameById}
                canEdit={can.edit}
                canDelete={can.delete}
                onEdit={(p) => setEditing({ profile: p })}
                onDelete={setDeleting}
                onHistory={setHistory}
              />
            ))}
          </div>
        </section>
      ))}

      {editing && (
        <ProfileFormModal
          formData={formData}
          customerId={customerId}
          profiles={state.profiles}
          profile={editing.profile}
          clothTypeId={editing.clothTypeId}
          onClose={() => setEditing(null)}
          onSaved={(message) => {
            toast.success(message);
            setEditing(null);
            reload();
          }}
        />
      )}
      {history && <ProfileHistoryModal profile={history} onClose={() => setHistory(null)} />}
      <ConfirmDialog
        isOpen={!!deleting}
        title="Delete saved measurements?"
        message={deleting ? `The ${deleting.clothTypeName} measurements${multiple ? ` "${deleting.name}"` : ''} will be deleted. Orders already taken keep their own copy.` : ''}
        confirmLabel="Delete"
        variant="danger"
        loading={busy}
        onConfirm={confirmDelete}
        onCancel={() => setDeleting(null)}
      />
    </div>
  );
};

export default CustomerMeasurementsPanel;
