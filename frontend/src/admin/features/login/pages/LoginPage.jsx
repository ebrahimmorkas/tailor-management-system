import { useState } from 'react';
import LoginForm from '../components/LoginForm';
import { useAuth } from '../hooks/useAuth';
import { useErrorToast } from '../../../../components/common/Toast';

/**
 * Shown by AdminApp whenever nobody is logged in. "Forgot password?" is added
 * here (via LoginForm's onForgotPassword) once that feature is built.
 */
const LoginPage = () => {
  const { login } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const toastErrors = useErrorToast();

  const handleSubmit = async ({ identifier, password }) => {
    setLoading(true);
    setError('');
    const result = await login(identifier, password);
    if (!result.success) {
      setError(result.message);
      toastErrors(result.message, 'Could not log in.');
    }
    setLoading(false);
  };

  return <LoginForm onSubmit={handleSubmit} loading={loading} error={error} />;
};

export default LoginPage;
