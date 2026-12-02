import Spinner from '../../../../components/common/Spinner/Spinner';

/**
 * "These users have this role and will lose access to its modules" - shown
 * before a role is deactivated or deleted. Nothing is blocked; it only informs.
 *
 * @param {{ userCount: number, users: Array<{ name, username }>, modules: string[] }|null} props.info
 * @param {boolean} props.loading
 * @param {string} props.error - the lookup failed (the action can still go ahead)
 */
const RoleUsersNotice = ({ info, loading, error }) => {
  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-500">
        <Spinner size="sm" /> Checking who has this role…
      </div>
    );
  }
  if (error) {
    return <p className="text-sm text-yellow-800">Could not check which users have this role ({error}).</p>;
  }
  if (!info) return null;

  if (info.userCount === 0) {
    return <p className="text-sm text-gray-600">No users have this role right now.</p>;
  }

  const more = info.userCount - info.users.length;
  return (
    <div className="rounded-lg bg-yellow-50 px-3 py-2 text-sm text-yellow-900 space-y-1">
      <p>
        <span className="font-semibold">{info.userCount}</span> user{info.userCount === 1 ? '' : 's'} ha{info.userCount === 1 ? 's' : 've'} this role
        {' '}and will lose access to {info.modules.length > 0 ? 'these modules:' : 'its modules.'}
        {info.modules.length > 0 && <span className="font-medium"> {info.modules.join(', ')}.</span>}
      </p>
      <p className="text-yellow-800">
        {info.users.map((user) => user.name || user.username).join(', ')}
        {more > 0 && ` and ${more} more`}
      </p>
    </div>
  );
};

export default RoleUsersNotice;
