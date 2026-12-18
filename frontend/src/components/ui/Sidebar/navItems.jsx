import {
  DashboardIcon,
  CustomersIcon,
  MeasurementsIcon,
  CustomerMeasurementsIcon,
  ClothesIcon,
  OrdersIcon,
  CompanySettingsIcon,
  RoleIcon,
  StaffUsersIcon,
  EmbroideryIcon,
  MakkhiIcon,
  FabricIcon,
  StockIcon,
  FlowIcon,
  WorkIcon,
  AssignmentIcon,
  MyWorkIcon,
  AuditTrailIcon,
} from './icons';

// moduleCode ties each nav item to its backend ModuleMaster.code (see
// backend/seeds/seedModuleMaster.js) - filterNavItemsByAssignedModules uses
// it to hide a section the signed-in user can't open: not assigned to the
// vendor, switched off platform-wide, or (staff) no permission in it. A
// module switched off only for this vendor stays listed and opens read-only.
// path is the page's URL segment: /admin/<path>.
// Add an entry here whenever a new module is built.
export const DEFAULT_NAV_ITEMS = [
  { key: 'dashboard', path: 'dashboard', label: 'Dashboard', icon: DashboardIcon, moduleCode: 'DASHBOARD' },
  { key: 'customers', path: 'customers', label: 'Customers', icon: CustomersIcon, moduleCode: 'CUSTOMERS' },
  { key: 'customerMeasurements', path: 'customer-measurements', label: 'Customer Measurements', icon: CustomerMeasurementsIcon, moduleCode: 'CUSTOMER_MEASUREMENTS' },
  { key: 'measurementMaster', path: 'measurement-master', label: 'Measurement Master', icon: MeasurementsIcon, moduleCode: 'MEASUREMENT_MASTER' },
  { key: 'typesOfClothes', path: 'types-of-clothes', label: 'Types of Clothes', icon: ClothesIcon, moduleCode: 'TYPES_OF_CLOTHES' },
  { key: 'embroideryMaster', path: 'embroidery-master', label: 'Embroidery Master', icon: EmbroideryIcon, moduleCode: 'EMBROIDERY_MASTER' },
  { key: 'makkhiMaster', path: 'makkhi-master', label: 'Makkhi Master', icon: MakkhiIcon, moduleCode: 'MAKKHI_MASTER' },
  { key: 'fabricMaster', path: 'fabric-master', label: 'Fabric Master', icon: FabricIcon, moduleCode: 'FABRIC_MASTER' },
  { key: 'fabricStock', path: 'fabric-stock', label: 'Fabric Stock', icon: StockIcon, moduleCode: 'FABRIC_STOCK' },
  { key: 'flowMaster', path: 'flow-master', label: 'Flow Master', icon: FlowIcon, moduleCode: 'FLOW_MASTER' },
  { key: 'workMaster', path: 'work-master', label: 'Work Master', icon: WorkIcon, moduleCode: 'WORK_MASTER' },
  { key: 'orders', path: 'orders', label: 'Orders', icon: OrdersIcon, moduleCode: 'ORDERS' },
  { key: 'workAssignments', path: 'work-assignments', label: 'Work Assignment', icon: AssignmentIcon, moduleCode: 'WORK_ASSIGNMENT' },
  { key: 'myWork', path: 'my-work', label: 'My Work', icon: MyWorkIcon, moduleCode: 'MY_WORK' },
  { key: 'roleMaster', path: 'role-master', label: 'Role Master', icon: RoleIcon, moduleCode: 'ROLE_MASTER' },
  { key: 'users', path: 'users', label: 'Users', icon: StaffUsersIcon, moduleCode: 'USERS' },
  { key: 'auditTrail', path: 'audit-trail', label: 'Audit Trail', icon: AuditTrailIcon, moduleCode: 'AUDIT_TRAIL' },
  { key: 'companySettings', path: 'company-settings', label: 'Company Settings', icon: CompanySettingsIcon, moduleCode: 'COMPANY_SETTINGS' },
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
