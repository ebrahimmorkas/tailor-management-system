import {
  DashboardIcon,
  CustomersIcon,
  AddUserIcon,
  MeasurementsIcon,
  ClothesIcon,
  OrdersIcon,
  CompanySettingsIcon,
  RoleIcon,
  EmbroideryIcon,
  MakkhiIcon,
} from './icons';

// moduleCode ties each nav item to its backend ModuleMaster.code (see
// backend/seeds/seedModuleMaster.js) - filterNavItemsByAssignedModules uses
// it to hide a section the vendor isn't currently assigned. The backend's
// assigned list already leaves out a module switched off platform-wide; a
// module switched off only for this vendor stays listed and opens read-only.
// Add an entry here whenever a new module is built.
export const DEFAULT_NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: DashboardIcon, moduleCode: 'DASHBOARD' },
  { key: 'customers', label: 'Customers', icon: CustomersIcon, moduleCode: 'CUSTOMERS' },
  { key: 'addUser', label: 'Add User', icon: AddUserIcon, moduleCode: 'ADD_USER' },
  { key: 'measurementMaster', label: 'Measurement Master', icon: MeasurementsIcon, moduleCode: 'MEASUREMENT_MASTER' },
  { key: 'typesOfClothes', label: 'Types of Clothes', icon: ClothesIcon, moduleCode: 'TYPES_OF_CLOTHES' },
  { key: 'embroideryMaster', label: 'Embroidery Master', icon: EmbroideryIcon, moduleCode: 'EMBROIDERY_MASTER' },
  { key: 'makkhiMaster', label: 'Makkhi Master', icon: MakkhiIcon, moduleCode: 'MAKKHI_MASTER' },
  { key: 'orders', label: 'Orders', icon: OrdersIcon, moduleCode: 'ORDERS' },
  { key: 'roleMaster', label: 'Role Master', icon: RoleIcon, moduleCode: 'ROLE_MASTER' },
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
