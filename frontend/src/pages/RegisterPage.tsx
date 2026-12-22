import { Link, Navigate, useLocation, useNavigate } from 'react-router';

import { AuthCard } from '../features/auth/AuthCard';
import { AccountCreatedError } from '../features/auth/authContext';
import { RegisterForm } from '../features/auth/RegisterForm';
import { type AuthNavigationState, readAuthNavigationState } from '../features/auth/redirects';
import { useAuth } from '../features/auth/useAuth';
import type { Registration } from '../types/auth';
import { pageTitle } from '../utils/pageTitle';

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { from } = readAuthNavigationState(location.state);

  // Success signs the user in, which re-renders this page as a redirect to `from`.
  async function handleSubmit(registration: Registration) {
    try {
      await register(registration);
    } catch (error) {
      if (!(error instanceof AccountCreatedError)) {
        throw error;
      }
      const state: AuthNavigationState = { from, notice: 'account-created' };
      await navigate('/login', { replace: true, state });
    }
  }

  if (user) {
    return <Navigate to={from} replace />;
  }

  const loginState: AuthNavigationState = { from };
  return (
    <>
      <title>{pageTitle('Create an account')}</title>
      <AuthCard
        title="Create your account"
        description="Join JobBoard to apply for jobs as a candidate or to hire as an employer."
        footer={
          <p>
            Already have an account?{' '}
            <Link to="/login" state={loginState}>
              Sign in
            </Link>
          </p>
        }
      >
        <RegisterForm onSubmit={handleSubmit} />
      </AuthCard>
    </>
  );
}
