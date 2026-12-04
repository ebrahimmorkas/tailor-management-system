const LockIcon = (props) => (
  <svg fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true" {...props}>
    <rect x="4.5" y="10.5" width="15" height="10.5" rx="2.25" />
    <path d="M7.5 10.5V7.5a4.5 4.5 0 019 0v3" />
    <path d="M12 14.25v3" />
  </svg>
);

const ShieldIcon = (props) => (
  <svg fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true" {...props}>
    <path d="M12 2.25l7.5 3v5.25c0 4.556-3.13 8.69-7.5 9.75-4.37-1.06-7.5-5.194-7.5-9.75V5.25l7.5-3z" />
    <path d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5" />
  </svg>
);

const VARIANTS = {
  // The signed-in user has no access anywhere.
  noAccess: {
    icon: LockIcon,
    badge: 'No access',
    title: "You don't have access yet",
    description: 'Contact your administrator.',
    tone: 'bg-blue-50 text-blue-600 ring-blue-100',
  },
  // The user opened something they are not allowed to use.
  denied: {
    icon: ShieldIcon,
    badge: 'Access denied',
    title: "You can't open this page",
    description: 'You do not have permission to use this page. Contact your administrator.',
    tone: 'bg-red-50 text-red-600 ring-red-100',
  },
};

/**
 * A full "you can't use this" state - for a user with no access at all
 * (variant "noAccess") or for a page they are not allowed to open (variant
 * "denied"). Not tied to any module: the text and actions can be replaced.
 *
 * @param {'noAccess'|'denied'} [props.variant]
 * @param {string} [props.title] - replaces the variant's title
 * @param {string} [props.description] - replaces the variant's description
 * @param {React.ReactNode} [props.children] - extra content under the description (e.g. who is signed in)
 * @param {React.ReactNode} [props.actions] - buttons
 * @param {boolean} [props.fullScreen] - fill the whole screen (no surrounding layout)
 * @param {string} [props.className]
 */
const AccessState = ({
  variant = 'noAccess',
  title,
  description,
  children,
  actions,
  fullScreen = false,
  className = '',
}) => {
  const config = VARIANTS[variant] || VARIANTS.noAccess;
  const Icon = config.icon;

  return (
    <div
      className={`flex items-center justify-center px-4 py-12 sm:px-6 ${fullScreen ? 'min-h-screen bg-gray-50' : 'min-h-[70vh]'} ${className}`}
      role="alert"
    >
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-6 text-center shadow-sm sm:p-10">
        <div className={`mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full ring-8 ${config.tone}`}>
          <Icon className="h-8 w-8" />
        </div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-gray-400">{config.badge}</p>
        <h1 className="text-xl font-semibold text-gray-900 sm:text-2xl">{title || config.title}</h1>
        <p className="mt-2 text-sm text-gray-500 sm:text-base">{description || config.description}</p>
        {children && <div className="mt-4">{children}</div>}
        {actions && <div className="mt-8 flex flex-col-reverse gap-2 sm:flex-row sm:justify-center">{actions}</div>}
      </div>
    </div>
  );
};

export default AccessState;
