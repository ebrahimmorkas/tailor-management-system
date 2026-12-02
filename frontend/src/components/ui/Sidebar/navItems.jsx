import {
  DashboardIcon,
  CustomersIcon,
  AddUserIcon,
  MeasurementsIcon,
  ClothesIcon,
  OrdersIcon,
  CompanySettingsIcon,
} from './icons';

// moduleCode ties each nav item to its backend ModuleMaster.code (see
// backend/seeds/seedModuleMaster.js) - filterNavItemsByAssignedModules uses
// it to hide a section the vendor's admin isn't currently assigned.
// featureFlag (optional) is the WebsiteMaster/CompanyMaster flag that must
// also be on - filterNavItemsByFeatureAccess hides the item when it is off.
// Add an entry here whenever a new module is built.
export const DEFAULT_NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: DashboardIcon, moduleCode: 'DASHBOARD' },
  { key: 'customers', label: 'Customers', icon: CustomersIcon, moduleCode: 'CUSTOMERS', featureFlag: 'isCustomersModuleFeatureOn' },
  { key: 'addUser', label: 'Add User', icon: AddUserIcon, moduleCode: 'ADD_USER', featureFlag: 'isAdminAddingUserFeatureAllowed' },
  { key: 'measurementMaster', label: 'Measurement Master', icon: MeasurementsIcon, moduleCode: 'MEASUREMENT_MASTER', featureFlag: 'isMeasurementMasterFeatureOn' },
  { key: 'typesOfClothes', label: 'Types of Clothes', icon: ClothesIcon, moduleCode: 'TYPES_OF_CLOTHES', featureFlag: 'isTypesOfClothesFeatureOn' },
  { key: 'orders', label: 'Orders', icon: OrdersIcon, moduleCode: 'ORDERS' },
  { key: 'companySettings', label: 'Company Settings', icon: CompanySettingsIcon, moduleCode: 'COMPANY_SETTINGS' },
];

/**
 * Filters nav items down to ones whose moduleCode is currently assigned.
 * `assignedCodes` null (still loading, or the lookup failed) means "unknown"
 * - fail open and show every item rather than blanking the sidebar.
 *
 * @param {Array} items
 * @param {Set<string>|null} assignedCodes
 */
export const filterNavItemsByAssignedModules = (items, assignedCodes) => {
  if (!assignedCodes) return items;
  return items.filter((item) => !item.moduleCode || assignedCodes.has(item.moduleCode));
};

/**
 * Hides nav items whose featureFlag is switched off for this vendor (vendor
 * flag AND platform flag). `featureAccess` null means still loading / lookup
 * failed: show everything.
 *
 * @param {Array} items
 * @param {Object<string, boolean>|null} featureAccess
 */
export const filterNavItemsByFeatureAccess = (items, featureAccess) => {
  if (!featureAccess) return items;
  return items.filter((item) => !item.featureFlag || featureAccess[item.featureFlag] !== false);
};
