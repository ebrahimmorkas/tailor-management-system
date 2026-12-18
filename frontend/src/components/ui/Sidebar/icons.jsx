const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  viewBox: '0 0 24 24',
};

export const DashboardIcon = (props) => (
  <svg {...base} {...props}>
    <rect x="3.75" y="3.75" width="7.5" height="7.5" rx="1.5" />
    <rect x="12.75" y="3.75" width="7.5" height="4.5" rx="1.5" />
    <rect x="12.75" y="10.5" width="7.5" height="9.75" rx="1.5" />
    <rect x="3.75" y="13.5" width="7.5" height="6.75" rx="1.5" />
  </svg>
);

export const ProductsIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M21 7.5l-9-5.25L3 7.5m18 0l-9 5.25m9-5.25v9l-9 5.25M3 7.5l9 5.25M3 7.5v9l9 5.25m0-9v9" />
  </svg>
);

export const InventoryIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M3.75 3.75h16.5v4.5H3.75z" />
    <path d="M5.25 8.25v10.5a1.5 1.5 0 001.5 1.5h10.5a1.5 1.5 0 001.5-1.5V8.25" />
    <path d="M9.75 12h4.5" />
  </svg>
);

export const ReviewIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M7.5 8.25h9m-9 3h5.25M2.25 12.76c0 1.6 1.123 2.994 2.707 3.227 1.087.16 2.185.283 3.293.369V21l4.076-4.076a1.526 1.526 0 011.037-.443 48.282 48.282 0 005.68-.494c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
  </svg>
);

export const CategoriesIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M9.568 3H5.25A2.25 2.25 0 003 5.25v4.318c0 .597.237 1.17.659 1.591l9.581 9.581c.699.699 1.78.872 2.607.33a18.095 18.095 0 005.223-5.223c.542-.827.369-1.908-.33-2.607L11.16 3.66A2.25 2.25 0 009.568 3z" />
    <path d="M6.375 6.75h.008v.008h-.008V6.75z" strokeWidth="2.25" />
  </svg>
);

export const OrdersIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m-2.978-.99l-1.163 10.474A1.125 1.125 0 004.973 21h14.054a1.125 1.125 0 001.117-1.253L18.98 9.51A1.125 1.125 0 0017.865 8.5H6.135a1.125 1.125 0 00-1.117.99z" />
  </svg>
);

export const CustomersIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.106A12.318 12.318 0 008.624 17c-2.331 0-4.512.645-6.374 1.766l-.001.109m12.751.147a12.354 12.354 0 01-6.374 1.766c-2.331 0-4.512-.645-6.374-1.766M15 19.128v-3.086a6.375 6.375 0 00-11.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
  </svg>
);

// A parcel box - the Courier Master.
export const CourierIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M3.75 7.5 12 3.75l8.25 3.75v9L12 20.25l-8.25-3.75z" />
    <path d="M3.75 7.5 12 11.25l8.25-3.75" />
    <path d="M12 11.25v9" />
    <path d="m7.875 5.625 8.25 3.75" />
  </svg>
);

export const DeliveryAgentIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M3 7.5h10.5v8.25H3z" />
    <path d="M13.5 10.5h3.75l2.25 2.625v2.625H13.5" />
    <circle cx="7" cy="17.25" r="1.75" />
    <circle cx="17" cy="17.25" r="1.75" />
  </svg>
);

export const AddUserIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="9" cy="7.5" r="3.25" />
    <path d="M2.75 19.5a6.25 6.25 0 0112.5 0" />
    <path d="M18.75 8.25v6m3-3h-6" />
  </svg>
);

export const PlaceOrderIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M15.75 10.5V6a3.75 3.75 0 10-7.5 0v4.5m-2.978-.99l-1.163 10.474A1.125 1.125 0 004.973 21h14.054a1.125 1.125 0 001.117-1.253L18.98 9.51A1.125 1.125 0 0017.865 8.5H6.135a1.125 1.125 0 00-1.117.99z" />
    <path d="M12 12.5v5m2.5-2.5h-5" />
  </svg>
);

export const DiscountIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="8.25" />
    <path d="M9.3 14.7l5.4-5.4" />
    <path d="M9.75 9.75h.008v.008H9.75V9.75z" strokeWidth="2.5" />
    <path d="M14.25 14.25h.008v.008h-.008v-.008z" strokeWidth="2.5" />
  </svg>
);

export const BannerIcon = (props) => (
  <svg {...base} {...props}>
    <rect x="2.25" y="4.5" width="19.5" height="15" rx="1.5" />
    <path d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159" />
    <path d="M14.25 13.5l1.909-1.909a2.25 2.25 0 013.182 0l1.909 1.909" />
    <circle cx="8.25" cy="8.625" r="1.125" />
  </svg>
);

export const AnnouncementIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M10.34 15.84c-.688-.06-1.386-.09-2.09-.09H7.5a4.5 4.5 0 110-9h.75c.704 0 1.402-.03 2.09-.09m0 9.18c.253.962.584 1.892.985 2.783.247.55.06 1.21-.463 1.511l-.657.38c-.551.318-1.26.117-1.527-.461a20.845 20.845 0 01-1.44-4.282m3.102.069a18.03 18.03 0 01-.59-4.59c0-1.586.205-3.124.59-4.59m0 9.18a23.848 23.848 0 018.835 2.535M10.34 6.66a23.847 23.847 0 008.835-2.535" />
  </svg>
);

export const BlogIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
  </svg>
);

export const AbandonedCartIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 1.994-4.766 2.591-7.343.16-.692-.348-1.356-1.058-1.356H5.106M7.5 14.25L5.106 5.272M6 18.75a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
    <path d="M12 8.25v3m0 3h.008v.008H12v-.008z" />
  </svg>
);

export const CompanySettingsIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H4a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H10a1.65 1.65 0 001-1.51V4a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V10c.36.24.8.38 1.28.38H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z" />
  </svg>
);

export const FreeCashIcon = (props) => (
  <svg {...base} {...props}>
    <rect x="2.25" y="6" width="19.5" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 6v-.75A2.25 2.25 0 018.25 3h9a2.25 2.25 0 012.25 2.25V6" />
  </svg>
);

export const FreeCashUsageIcon = (props) => (
  <svg {...base} {...props}>
    <rect x="2.25" y="6" width="19.5" height="12" rx="2" />
    <path d="M6 14.25l3-3 2.25 2.25L15 9.75l3 3" />
  </svg>
);

export const BrandIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M20.25 7.5V6a2.25 2.25 0 00-2.25-2.25H6A2.25 2.25 0 003.75 6v1.5m16.5 0v10.5A2.25 2.25 0 0118 20.25H6a2.25 2.25 0 01-2.25-2.25V7.5m16.5 0H3.75" />
    <path d="M8.25 12h7.5M8.25 15.75h4.5" />
  </svg>
);

export const BulkUpdateProductsIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9" />
    <path d="M15 13l-3-3m0 0l-3 3m3-3v12" />
  </svg>
);

export const GroupIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="8.25" cy="7.5" r="2.75" />
    <circle cx="16.5" cy="8.625" r="2.25" />
    <path d="M2.75 19.125a5.5 5.5 0 0111 0" />
    <path d="M14.75 19.125a4.25 4.25 0 018.083-1.837" />
  </svg>
);

export const EmailTemplateIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M3.75 6.75A2.25 2.25 0 016 4.5h12a2.25 2.25 0 012.25 2.25v10.5A2.25 2.25 0 0118 19.5H6a2.25 2.25 0 01-2.25-2.25V6.75z" />
    <path d="M3.75 7.5l8.25 6 8.25-6" />
  </svg>
);

// A paper plane - the Send Email module.
export const SendEmailIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M6 12 3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5" />
  </svg>
);

export const MenuIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

export const CloseIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M6 18L18 6M6 6l12 12" />
  </svg>
);

export const LogoutIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M8.25 9V5.25A2.25 2.25 0 0110.5 3h6a2.25 2.25 0 012.25 2.25v13.5A2.25 2.25 0 0116.5 21h-6a2.25 2.25 0 01-2.25-2.25V15" />
    <path d="M12 12h9m0 0l-3-3m3 3l-3 3" />
  </svg>
);

// A tape measure - the Measurements module.
export const MeasurementsIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="9" cy="12" r="6" />
    <circle cx="9" cy="12" r="1.5" />
    <path d="M15 12h6v4h-6" />
    <path d="M17 12v1.5M19 12v1.5" />
  </svg>
);

// A person with a ruler - each customer's saved measurements.
export const CustomerMeasurementsIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="8" cy="7" r="3" />
    <path d="M3 20v-1a5 5 0 0 1 8-4" />
    <path d="M14 21l7-7-3-3-7 7v3z" />
    <path d="M16 16l1 1M18 14l1 1" />
  </svg>
);

// A shirt - the Types of Clothes module.
export const ClothesIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M9 3.75L4.5 6 2.25 10.5l3 1.5 1.5-1.5v9.75h10.5V10.5l1.5 1.5 3-1.5L19.5 6 15 3.75" />
    <path d="M9 3.75a3 3 0 006 0" />
  </svg>
);

// A person with an ID badge - staff users who sign in to the admin panel.
export const StaffUsersIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="9" cy="7.5" r="3.25" />
    <path d="M2.75 19.5a6.25 6.25 0 019.5-5.33" />
    <rect x="14.25" y="12.75" width="7" height="7.5" rx="1.25" />
    <path d="M16.5 15.75h2.5m-2.5 2h1.5" />
  </svg>
);

export const RoleIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M12 2.25l7.5 3v5.25c0 4.556-3.13 8.69-7.5 9.75-4.37-1.06-7.5-5.194-7.5-9.75V5.25l7.5-3z" />
    <path d="M9 11.25l2.25 2.25L15 9.75" />
  </svg>
);

// Needle and thread.
export const EmbroideryIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M19.5 4.5L6 18" />
    <path d="M17.25 3.75a1.06 1.06 0 011.5 0l1.5 1.5a1.06 1.06 0 010 1.5" />
    <path d="M6 18c-1.5 1.5-3.75 1.5-3.75 0S5.25 13.5 9 15s4.5 4.5 7.5 3.75" />
  </svg>
);

// A small motif (four petals around a centre).
export const MakkhiIcon = (props) => (
  <svg {...base} {...props}>
    <circle cx="12" cy="12" r="1.5" />
    <path d="M12 10.5c-1.5-2.25-1.5-4.5 0-6.75 1.5 2.25 1.5 4.5 0 6.75z" />
    <path d="M12 13.5c1.5 2.25 1.5 4.5 0 6.75-1.5-2.25-1.5-4.5 0-6.75z" />
    <path d="M10.5 12c-2.25 1.5-4.5 1.5-6.75 0 2.25-1.5 4.5-1.5 6.75 0z" />
    <path d="M13.5 12c2.25-1.5 4.5-1.5 6.75 0-2.25 1.5-4.5 1.5-6.75 0z" />
  </svg>
);

// A fabric roll (a cylinder with the cloth unrolling from it).
export const FabricIcon = (props) => (
  <svg {...base} {...props}>
    <ellipse cx="7.5" cy="7.5" rx="3" ry="4.5" />
    <circle cx="7.5" cy="7.5" r="1" />
    <path d="M7.5 3h9a3 4.5 0 010 9h-9" />
    <path d="M16.5 12v8.25l-2.25-1.5-2.25 1.5V12" />
  </svg>
);

// Stacked boxes on a shelf (stock).
export const StockIcon = (props) => (
  <svg {...base} {...props}>
    <rect x="3.75" y="11.25" width="7.5" height="6.75" rx="1" />
    <rect x="12.75" y="11.25" width="7.5" height="6.75" rx="1" />
    <rect x="8.25" y="3.75" width="7.5" height="6.75" rx="1" />
    <path d="M2.25 20.25h19.5" />
  </svg>
);

// Three connected steps (the order flow between shops).
export const FlowIcon = (props) => (
  <svg {...base} {...props}>
    <rect x="3" y="3.75" width="6" height="4.5" rx="1" />
    <rect x="15" y="9.75" width="6" height="4.5" rx="1" />
    <rect x="3" y="15.75" width="6" height="4.5" rx="1" />
    <path d="M9 6h3.75a1.5 1.5 0 011.5 1.5V12H15" />
    <path d="M15 12h-.75v4.5a1.5 1.5 0 01-1.5 1.5H9" />
  </svg>
);

// A wrench (a job / work done on a garment).
export const WorkIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M14.7 6.3a4 4 0 00-5.4 5.1L3.75 16.95a1.75 1.75 0 002.47 2.47l5.55-5.55a4 4 0 005.1-5.4l-2.37 2.37-2.12-.53-.53-2.12 2.37-2.37z" />
  </svg>
);

// Work Assignment: a clipboard with a person - work given to people.
export const AssignmentIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M9 4.5H7.5A1.5 1.5 0 006 6v13.5A1.5 1.5 0 007.5 21h9a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H15" />
    <rect x="9" y="3" width="6" height="3" rx="1" />
    <circle cx="12" cy="11.25" r="2" />
    <path d="M8.75 17.25a3.25 3.25 0 016.5 0" />
  </svg>
);

// My Work: a checklist.
export const MyWorkIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M9 6.75h10.5M9 12h10.5M9 17.25h10.5" />
    <path d="M3.75 6.5l1 1 2-2M3.75 11.75l1 1 2-2M3.75 17l1 1 2-2" />
  </svg>
);

// A clipboard with a clock - the Audit Trail (who did what, when).
export const AuditTrailIcon = (props) => (
  <svg {...base} {...props}>
    <path d="M9 4.5H7.5A1.5 1.5 0 006 6v13.5A1.5 1.5 0 007.5 21H11" />
    <path d="M15 4.5h1.5A1.5 1.5 0 0118 6v3" />
    <rect x="9" y="3" width="6" height="3" rx="1" />
    <circle cx="16.5" cy="16.5" r="4.5" />
    <path d="M16.5 14.25v2.25l1.5 1" />
  </svg>
);
