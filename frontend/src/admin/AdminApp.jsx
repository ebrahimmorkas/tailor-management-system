import { useCallback } from 'react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from './features/login/hooks/useAuth';
import LoginPage from './features/login/pages/LoginPage';
import ModuleAccessProvider from './modules/context/ModuleAccessProvider';
import { useModuleAccess, useModuleAccessState } from './modules/hooks/useModuleAccess';
import NoAccessPage from './pages/NoAccessPage';
import Spinner from '../components/common/Spinner';
import EmptyState from '../components/common/EmptyState';
import AccessState from '../components/common/AccessState';
import Button from '../components/common/Buttons/Button';
import ErrorBoundary from '../components/common/ErrorBoundary';
import NotFoundPage from '../client/components/errors/NotFoundPage';
import MeasurementMasterPage from './features/measurementMaster/pages/MeasurementMasterPage';
import CustomersPage from './features/customers/pages/CustomersPage';
import CustomerMeasurementsPage from './features/customerMeasurements/pages/CustomerMeasurementsPage';
import CompanySettingsPage from './features/companySettings/pages/CompanySettingsPage';
import TypesOfClothesPage from './features/typesOfClothes/pages/TypesOfClothesPage';
import RoleMasterPage from './features/roleMaster/pages/RoleMasterPage';
import UsersPage from './features/users/pages/UsersPage';
import EmbroideryMasterPage from './features/embroideryMaster/pages/EmbroideryMasterPage';
import FabricMasterPage from './features/fabricMaster/pages/FabricMasterPage';
import FabricStockPage from './features/fabricStock/pages/FabricStockPage';
import MakkhiMasterPage from './features/makkhiMaster/pages/MakkhiMasterPage';
import FlowMasterPage from './features/flowMaster/pages/FlowMasterPage';
import WorkMasterPage from './features/workMaster/pages/WorkMasterPage';
import CreateOrderPage from './features/orders/pages/CreateOrderPage';
import OrdersPage from './features/orders/pages/OrdersPage';
import OrderDetailsPage from './features/orders/pages/OrderDetailsPage';
import OrderWorkPage from './features/workAssignment/pages/OrderWorkPage';
import WorkAssignmentsPage from './features/workAssignment/pages/WorkAssignmentsPage';
import MyWorkPage from './features/workAssignment/pages/MyWorkPage';
import AuditTrailPage from './features/auditTrail/pages/AuditTrailPage';
import DashboardPage from './features/workAssignment/pages/DashboardPage';
import Sidebar, { DEFAULT_NAV_ITEMS, filterNavItemsByAssignedModules } from '../components/ui/Sidebar';

const ADMIN_BASE_PATH = '/admin';
const PAGE_LABELS = DEFAULT_NAV_ITEMS.reduce((acc, item) => {
  acc[item.key] = item.label;
  return acc;
}, {});
// URL segment (/admin/<path>) <-> page key.
const KEY_BY_PATH = DEFAULT_NAV_ITEMS.reduce((acc, item) => {
  acc[item.path] = item.key;
  return acc;
}, {});
const pathOf = (key) => DEFAULT_NAV_ITEMS.find((item) => item.key === key)?.path || '';
const adminPageUrl = (key) => `${ADMIN_BASE_PATH}/${pathOf(key)}`;

const FullScreenSpinner = () => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50">
    <Spinner size="lg" />
  </div>
);

// Pages with their own sub pages (/admin/<path>/<sub path>). Every other page
// has none - a sub path there is "not found".
// Orders:
//   /admin/orders            the orders list
//   /admin/orders/new        take an order
//   /admin/orders/<id>       one order, read-only
//   /admin/orders/<id>/edit  edit it
//   /admin/orders/<id>/work  its work and deliveries (Work Assignment)
const ORDERS_NEW_PATH = 'new';
const ORDERS_EDIT_SEGMENT = 'edit';
const ORDERS_WORK_SEGMENT = 'work';
const renderOrdersPage = (subPath, onNotFound) => {
  const basePath = adminPageUrl('orders');
  if (!subPath) return <OrdersPage basePath={basePath} />;
  if (subPath === ORDERS_NEW_PATH) return <CreateOrderPage key="new" basePath={basePath} />;
  const [id, action, ...rest] = subPath.split('/');
  let orderId = '';
  try {
    orderId = decodeURIComponent(id || '');
  } catch {
    orderId = '';
  }
  if (!orderId || rest.length) return <NotFoundPage onGoHome={onNotFound} />;
  if (!action) return <OrderDetailsPage key={orderId} orderId={orderId} basePath={basePath} />;
  if (action === ORDERS_EDIT_SEGMENT) return <CreateOrderPage key={`edit-${orderId}`} orderId={orderId} basePath={basePath} />;
  if (action === ORDERS_WORK_SEGMENT) return <OrderWorkGate key={`work-${orderId}`} orderId={orderId} basePath={basePath} />;
  return <NotFoundPage onGoHome={onNotFound} />;
};

// An order's work page needs Work Assignment (view) as well as Orders.
const OrderWorkGate = ({ orderId, basePath }) => {
  const access = useModuleAccess('WORK_ASSIGNMENT');
  if (!access.can('view')) return <AccessState variant="denied" />;
  return <OrderWorkPage orderId={orderId} basePath={basePath} />;
};

const renderSubPage = (page, subPath, onNotFound) => {
  if (page === 'orders') return renderOrdersPage(subPath, onNotFound);
  return <NotFoundPage onGoHome={onNotFound} />;
};

const PAGES_WITH_SUB_PAGES = new Set(['orders']);

const renderPage = (page) => {
  switch (page) {
    case 'dashboard':
      return <DashboardPage />;
    case 'workAssignments':
      return <WorkAssignmentsPage ordersPath={adminPageUrl('orders')} />;
    case 'myWork':
      return <MyWorkPage />;
    case 'auditTrail':
      return <AuditTrailPage />;
    case 'customers':
      return <CustomersPage />;
    case 'customerMeasurements':
      return <CustomerMeasurementsPage />;
    case 'measurementMaster':
      return <MeasurementMasterPage />;
    case 'typesOfClothes':
      return <TypesOfClothesPage />;
    case 'embroideryMaster':
      return <EmbroideryMasterPage />;
    case 'makkhiMaster':
      return <MakkhiMasterPage />;
    case 'fabricMaster':
      return <FabricMasterPage />;
    case 'fabricStock':
      return <FabricStockPage />;
    case 'flowMaster':
      return <FlowMasterPage />;
    case 'workMaster':
      return <WorkMasterPage />;
    case 'roleMaster':
      return <RoleMasterPage />;
    case 'users':
      return <UsersPage />;
    case 'companySettings':
      return <CompanySettingsPage />;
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
 *   - a staff user with no permission yet sees the Dashboard and their own
 *     work; with not even those, the No Access page;
 *   - a page the user may not open (e.g. a stored / hand-edited page key)
 *     shows Access Denied - the backend refuses its data anyway.
 */
const AdminShell = ({ user, onLogout }) => {
  const access = useModuleAccessState();
  const navigate = useNavigate();
  const { pagePath, '*': subPath = '' } = useParams();
  const navItems = filterNavItemsByAssignedModules(DEFAULT_NAV_ITEMS, access.status === 'ready' ? access.assignedCodes : null);
  const firstAllowedPage = navItems[0]?.key ?? null;
  const activePage = pagePath ? KEY_BY_PATH[pagePath] || null : null;
  const isActivePageAllowed = !!activePage && navItems.some((item) => item.key === activePage);
  const goTo = useCallback((key) => navigate(adminPageUrl(key)), [navigate]);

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

  // /admin on its own opens the first page this user can use.
  if (!pagePath && firstAllowedPage) return <Navigate to={adminPageUrl(firstAllowedPage)} replace />;

  return (
    <div className="md:flex min-h-screen bg-gray-50">
      <Sidebar
        items={navItems}
        activeKey={isActivePageAllowed ? activePage : null}
        onNavigate={goTo}
        user={user}
        onLogout={onLogout}
      />
      <div className="flex-1 min-w-0">
        <ErrorBoundary resetKey={`${pagePath}/${subPath}`} homePath={ADMIN_BASE_PATH}>
          {!activePage ? (
            <NotFoundPage onGoHome={() => navigate(ADMIN_BASE_PATH)} />
          ) : isActivePageAllowed ? (
            PAGES_WITH_SUB_PAGES.has(activePage) || subPath
              ? renderSubPage(activePage, subPath.replace(/\/+$/, ''), () => navigate(ADMIN_BASE_PATH))
              : renderPage(activePage)
          ) : (
            <AccessState
              variant="denied"
              actions={firstAllowedPage && <Button onClick={() => goTo(firstAllowedPage)}>Go to {PAGE_LABELS[firstAllowedPage] || 'home'}</Button>}
            />
          )}
        </ErrorBoundary>
      </div>
    </div>
  );
};

/**
 * The admin panel (/admin/<page path>, see navItems.jsx). Not logged in -> LoginPage. Logged in -> the
 * user's access is loaded once (ModuleAccessProvider) and AdminShell shows
 * what they may use.
 *
 * To add a module's page: build it under admin/features/<name>/pages and add
 * a branch to renderPage above (its sidebar entry lives in
 * components/ui/Sidebar/navItems.jsx).
 */
function AdminApp() {
  const { isAuthenticated, isLoading, user, logout } = useAuth();
  const navigate = useNavigate();

  // The next person to sign in on this tab starts on their first page.
  const handleLogout = useCallback(async () => {
    await logout();
    navigate(ADMIN_BASE_PATH, { replace: true });
  }, [logout, navigate]);

  if (isLoading) return <FullScreenSpinner />;
  if (!isAuthenticated) return <LoginPage />;

  const shell = <AdminShell key={user?._id} user={user} onLogout={handleLogout} />;
  return (
    <ModuleAccessProvider enabled userKey={user?._id}>
      <Routes>
        <Route index element={shell} />
        <Route path=":pagePath/*" element={shell} />
        <Route path="*" element={<Navigate to={ADMIN_BASE_PATH} replace />} />
      </Routes>
    </ModuleAccessProvider>
  );
}

export default AdminApp;
