import { useAuth } from './features/login/hooks/useAuth';
import LoginPage from './features/login/pages/LoginPage';
import { useAssignedModules } from './modules/hooks/useAssignedModules';
import { useSessionStorageState } from '../hooks/useSessionStorageState';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import MeasurementMasterPage from './features/measurementMaster/pages/MeasurementMasterPage';
import CustomersPage from './features/customers/pages/CustomersPage';
import CompanySettingsPage from './features/companySettings/pages/CompanySettingsPage';
import TypesOfClothesPage from './features/typesOfClothes/pages/TypesOfClothesPage';
import RoleMasterPage from './features/roleMaster/pages/RoleMasterPage';
import EmbroideryMasterPage from './features/embroideryMaster/pages/EmbroideryMasterPage';
import MakkhiMasterPage from './features/makkhiMaster/pages/MakkhiMasterPage';
import Sidebar, { DEFAULT_NAV_ITEMS, filterNavItemsByAssignedModules } from '../components/ui/Sidebar';

const PAGE_LABELS = DEFAULT_NAV_ITEMS.reduce((acc, item) => {
  acc[item.key] = item.label;
  return acc;
}, {});

/**
 * The admin panel (/admin). Not logged in -> LoginPage. Logged in -> the
 * sidebar, showing the modules assigned to this vendor that are switched on
 * platform-wide (a module switched off only for this vendor still shows and
 * opens read-only), and the active page.
 *
 * To add a module's page: build it under admin/features/<name>/pages and add
 * a branch to renderPage below (its sidebar entry lives in
 * components/ui/Sidebar/navItems.jsx).
 */
function AdminApp() {
  const { isAuthenticated, isLoading, user, logout } = useAuth();
  const { assignedCodes } = useAssignedModules(isAuthenticated);
  const navItems = filterNavItemsByAssignedModules(DEFAULT_NAV_ITEMS, assignedCodes);
  const [activePage, setActivePage] = useSessionStorageState('tms.admin.activePage', 'dashboard');

  // The stored page may not be assigned to this vendor (any more) - fall back
  // to the first section that is, once the assigned modules have loaded.
  const isActivePageAllowed = navItems.some((item) => item.key === activePage);
  const effectiveActivePage = isActivePageAllowed ? activePage : (navItems[0]?.key ?? activePage);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (effectiveActivePage) {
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
      case 'roleMaster':
        return <RoleMasterPage />;
      case 'companySettings':
        return <CompanySettingsPage />;
      // case 'orders': return <OrdersPage />;
      default:
        return (
          <EmptyState
            title={`${PAGE_LABELS[effectiveActivePage] || 'This page'} is coming soon`}
            description="This section hasn't been built yet."
            className="max-w-6xl mx-auto p-6"
          />
        );
    }
  };

  return (
    <div className="md:flex min-h-screen bg-gray-50">
      <Sidebar
        items={navItems}
        activeKey={effectiveActivePage}
        onNavigate={setActivePage}
        user={user}
        onLogout={logout}
      />
      <div className="flex-1 min-w-0">{renderPage()}</div>
    </div>
  );
}

export default AdminApp;
