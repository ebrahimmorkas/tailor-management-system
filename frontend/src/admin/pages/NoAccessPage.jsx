import AccessState from '../../components/common/AccessState';
import Button from '../../components/common/Buttons/Button';

/**
 * Shown instead of the admin panel to a signed-in user who has no access to
 * any module, not even the Dashboard (which is open to every user once it is
 * assigned to the vendor).
 *
 * @param {{ name?: string, email?: string }} [props.user] - who is signed in
 * @param {Function} props.onLogout
 * @param {Function} [props.onRetry] - check again (e.g. after the owner gave access)
 */
const NoAccessPage = ({ user, onLogout, onRetry }) => (
  <AccessState
    variant="noAccess"
    fullScreen
    title="No access"
    description="Your account does not have access to any part of the system yet. Contact your administrator."
    actions={(
      <>
        {onRetry && <Button variant="outline" onClick={onRetry}>Check again</Button>}
        <Button onClick={onLogout}>Log out</Button>
      </>
    )}
  >
    {user && (
      <p className="text-xs text-gray-400">
        Signed in as <span className="font-medium text-gray-600">{user.name || user.email}</span>
        {user.name && user.email ? ` (${user.email})` : ''}
      </p>
    )}
  </AccessState>
);

export default NoAccessPage;
