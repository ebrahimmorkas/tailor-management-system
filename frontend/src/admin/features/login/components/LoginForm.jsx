import { useState } from 'react';
import InputField from '../../../../components/common/InputField/InputField';
import Button from '../../../../components/common/Buttons/Button';
import { required } from '../../../../utils/index';
import theme from '../theme/theme';

/**
 * @param {Object} props - Component properties
 * @param {Function} props.onSubmit - Called with { identifier, password } when the form is submitted
 * @param {boolean} props.loading - Show loading state on the submit button
 * @param {string} props.error - Top-level error message (e.g. "Invalid credentials")
 * @param {Function} [props.onForgotPassword] - Called when "Forgot password?" is clicked; the link is hidden without it
 * @param {string} props.className - Additional CSS classes for the wrapping card
 */
const LoginForm = ({
  onSubmit,
  loading = false,
  error = '',
  onForgotPassword,
  className = '',
}) => {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const identifierValidations = [required('Enter your username, email or phone number')];

  const handleSubmit = (e) => {
    e.preventDefault();
    // Read straight from the DOM instead of trusting React state alone -
    // browser autofill sets the input's real value without always firing a
    // change event React's controlled state picks up in time, which made the
    // very first submit go out with stale (often empty) credentials.
    const form = e.target;
    const domIdentifier = (form.elements.namedItem('identifier')?.value ?? identifier).trim();
    const domPassword = form.elements.namedItem('password')?.value ?? password;
    setIdentifier(domIdentifier);
    setPassword(domPassword);
    if (onSubmit) {
      onSubmit({ identifier: domIdentifier, password: domPassword });
    }
  };

  return (
    <div className={`w-full min-h-screen flex items-center justify-center ${theme.page.background} px-4`}>
      <div className={`w-full max-w-sm ${theme.card.background} rounded-xl shadow-md p-8 ${className}`}>
        <div className="mb-6 text-center">
          <div className={`mx-auto mb-4 ${theme.logo.className}`} aria-hidden="true">
            {theme.logo.text}
          </div>
          <h1 className={`text-2xl font-semibold ${theme.text.heading}`}>
            Welcome back
          </h1>
          <p className={`mt-1 text-sm ${theme.text.subheading}`}>
            Sign in to the admin panel
          </p>
        </div>

        {/* Top-level error */}
        {error && (
          <div
            className={`mb-4 px-4 py-2 rounded-lg text-sm ${theme.alert.error.background} border ${theme.alert.error.border} ${theme.alert.error.text}`}
            role="alert"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="mb-4">
            <InputField
              type="text"
              name="identifier"
              id="login-identifier"
              placeholder="Username, email or phone"
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              validations={identifierValidations}
              required
              disabled={loading}
              className="w-full mb-2"
            />
          </div>

          <div className="mb-2">
            <InputField
              type="password"
              name="password"
              id="login-password"
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required={false}
              disabled={loading}
              className="w-full mb-2"
            />
          </div>

          <div className="flex items-center justify-end mb-6 min-h-5">
            {onForgotPassword && (
              <button
                type="button"
                onClick={onForgotPassword}
                className={`text-sm font-medium cursor-pointer ${theme.link.default}`}
              >
                Forgot password?
              </button>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="md"
            fullWidth
            loading={loading}
            loadingText="Signing in..."
          >
            Sign in
          </Button>
        </form>
      </div>
    </div>
  );
};

export default LoginForm;
