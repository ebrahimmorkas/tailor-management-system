/**
 * Central color theme.
 *
 * Every component should pull its colors from here instead of hardcoding
 * Tailwind color classes inline. To re-theme the app, edit this file only.
 */
const theme = {
  // Brand mark at the top of the login card. Swap for an <img> logo later.
  logo: {
    text: 'T',
    className: 'w-14 h-14 rounded-2xl flex items-center justify-center text-2xl font-bold bg-blue-600 text-white shadow-md',
  },
  page: {
    background: 'bg-gray-50',
  },
  card: {
    background: 'bg-white',
  },
  text: {
    heading: 'text-gray-900',
    subheading: 'text-gray-500',
    body: 'text-gray-600',
  },
  alert: {
    error: {
      background: 'bg-red-50',
      border: 'border-red-200',
      text: 'text-red-600',
    },
    success: {
      background: 'bg-green-50',
      border: 'border-green-200',
      text: 'text-green-700',
    },
  },
  link: {
    default: 'text-blue-600 hover:text-blue-700',
  },
  checkbox: {
    default: 'border-gray-300 text-blue-600 focus:ring-blue-500',
  },
  button: {
    primary: 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer',
  },
};

export default theme;