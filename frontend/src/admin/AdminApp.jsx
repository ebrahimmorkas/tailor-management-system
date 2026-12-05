import { useCallback, useEffect, useRef } from 'react';
import { useAuth } from './features/login/hooks/useAuth';
import LoginPage from './features/login/pages/LoginPage';
import ModuleAccessProvider from './modules/context/ModuleAccessProvider';
import { useModuleAccessState } from './modules/hooks/useModuleAccess';
import NoAccessPage from './pages/NoAccessPage';
import { useSessionStorageState } from '../hooks/useSessionStorageState';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import AccessState from '../components/common/AccessState';
import Button from '../components/common/Buttons/Button';
import MeasurementMasterPage from './features/measurementMaster/pages/MeasurementMasterPage';
import CustomersPage from './features/customers/pages/CustomersPage';
import CompanySettingsPage from './features/companySettings/pages/CompanySettingsPage';
import TypesOfClothesPage from './features/typesOfClothes/pages/TypesOfClothesPage';
import RoleMasterPage from './features/roleMaster/pages/RoleMasterPage';
import UsersPage from './features/users/pages/UsersPage';
import EmbroideryMasterPage from './features/embroideryMaster/pages/EmbroideryMasterPage';
import MakkhiMasterPage from './features/makkhiMaster/pages/MakkhiMasterPage';
import FlowMasterPage from './features/flowMaster/pages/FlowMasterPage';
import DesignationMasterPage from './features/designationMaster/pages/DesignationMasterPage';
import Sidebar, { DEFAULT_NAV_ITEMS, filterNavItemsByAssignedModules } from '../components/ui/Sidebar';

const DEFAULT_PAGE = 'dashboard';
const PAGE_LABELS = DEFAULT_NAV_ITEMS.reduce((acc, item) => {
  acc[item.key] = item.label;
  return acc;
}, {});
const KNOWN_PAGES = new Set(Object.keys(PAGE_LABELS));

const FullScreenSpinner = () => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50">
    <Spinner size="lg" />
  </div>
);

const renderPage = (page) => {
  switch (page) {
    case 'customers':
      return <CustomersPage />;
    case 'measurementMaster':
      return <MeasurementMasterPage />;
    case 'typesOfClothes':
      return <TypesOfClothesPage />;
    case 'embroideryMaster':
      return <EmbroideryMasterPage />;
    case 'makkhiMaster':
      return <MakkhiMasterPage />;
    case 'flowMaster':
      return <FlowMasterPage />;
    case 'roleMaster':
      return <RoleMasterPage />;
    case 'designationMaster':
      return <DesignationMasterPage />;
    case 'users':
      return <UsersPage />;
    case 'companySettings':
      return <CompanySettingsPage />;
    // case 'orders': return <OrdersPage />;
    default:
      return (
        <EmptyState
          title={`${PAGE_LABELS[page] || 'This page'} is coming soon`}
          description="This section hasn't been built yet."
          className="max-w-6xl mx-auto p-6"
        />
      );
  }
};

/**
 * The signed-in admin panel: the sidebar shows only the modules the user can
 * open (assigned to the vendor, switched on platform-wide, and - for staff -
 * holding at least one permission in it); a module switched off only for
 * this vendor still shows and opens read-only.
 *   - a staff user with no access anywhere sees the No Access page;
 *   - a page the user may not open (e.g. a stored / hand-edited page key)
 *     shows Access Denied - the backend refuses its data anyway.
 */
const AdminShell = ({ user, onLogout }) => {
  const access = useModuleAccessState();
  const [activePage, setActivePage] = useSessionStorageState('tms.admin.activePage', DEFAULT_PAGE);
  const navItems = filterNavItemsByAssignedModules(DEFAULT_NAV_ITEMS, access.status === 'ready' ? access.assignedCodes : null);
  const isActivePageAllowed = navItems.some((item) => item.key === activePage);
  const firstAllowedPage = navItems[0]?.key ?? DEFAULT_PAGE;

  // The default landing page the user can't open (e.g. no Dashboard) is not
  // "opening a forbidden page" - just start on the first page they can.
  const settledRef = useRef(false);
  useEffect(() => {
    if (access.status !== 'ready' || settledRef.current) return;
    settledRef.current = true;
    if (!isActivePageAllowed && (activePage === DEFAULT_PAGE || !KNOWN_PAGES.has(activePage))) {
      setActivePage(firstAllowedPage);
    }
  }, [access.status, isActivePageAllowed, activePage, firstAllowedPage, setActivePage]);

  if (access.status === 'idle' || access.status === 'loading') return <FullScreenSpinner />;

  if (access.status === 'error') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4">
        <EmptyState
          title="Could not load your access"
          description={access.error?.message || 'Something went wrong. Please try again.'}
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={onLogout}>Log out</Button>
              <Button onClick={access.reload}>Try again</Button>
            </div>
          )}
        />
      </div>
    );
  }

  if (!access.hasAccess) return <NoAccessPage user={user} onLogout={onLogout} onRetry={access.reload} />;

  return (
    <div className="md:flex min-h-screen bg-gray-50">
      <Sidebar
        items={navItems}
        activeKey={isActivePageAllowed ? activePage : null}
        onNavigate={setActivePage}
        user={user}
        onLogout={onLogout}
      />
      <div className="flex-1 min-w-0">
        {isActivePageAllowed ? renderPage(activePage) : (
          <AccessState
            variant="denied"
            actions={<Button onClick={() => setActivePage(firstAllowedPage)}>Go to {PAGE_LABELS[firstAllowedPage] || 'home'}</Button>}
          />
        )}
      </div>
    </div>
  );
};

/**
 * The admin panel (/admin). Not logged in -> LoginPage. Logged in -> the
 * user's access is loaded once (ModuleAccessProvider) and AdminShell shows
 * what they may use.
 *
 * To add a module's page: build it under admin/features/<name>/pages and add
 * a branch to renderPage above (its sidebar entry lives in
 * components/ui/Sidebar/navItems.jsx).
 */
function AdminApp() {
  const { isAuthenticated, isLoading, user, logout } = useAuth();
  const [, setActivePage] = useSessionStorageState('tms.admin.activePage', DEFAULT_PAGE);

  // The next person to sign in on this tab starts on the default page.
  const handleLogout = useCallback(async () => {
    setActivePage(DEFAULT_PAGE);
    await logout();
  }, [logout, setActivePage]);

  if (isLoading) return <FullScreenSpinner />;
  if (!isAuthenticated) return <LoginPage />;

  return (
    <ModuleAccessProvider enabled userKey={user?._id}>
      <AdminShell key={user?._id} user={user} onLogout={handleLogout} />
    </ModuleAccessProvider>
  );
}

export default AdminApp;
