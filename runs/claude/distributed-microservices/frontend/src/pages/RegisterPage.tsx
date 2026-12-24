import { Link, Navigate, useLocation, useNavigate } from 'react-router';

import { LOGIN_PATH } from '../app/paths';
import { AuthCard } from '../features/auth/AuthCard';
import { AccountCreatedError } from '../features/auth/authContext';
import { RegisterForm } from '../features/auth/RegisterForm';
import {
  type AuthNavigationState,
  forwardReturn,
  readAuthNavigationState,
} from '../features/auth/redirects';
import { useAuth } from '../features/auth/useAuth';
import type { Registration } from '../types/auth';
import { pageTitle } from '../utils/pageTitle';

export function RegisterPage() {
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const target = readAuthNavigationState(location.state);
  const { from, returnState } = target;

  // Success signs the user in, which re-renders this page as a redirect to `from`.
  async function handleSubmit(registration: Registration) {
    try {
      await register(registration);
    } catch (error) {
      if (!(error instanceof AccountCreatedError)) {
        throw error;
      }
      const state: AuthNavigationState = { ...forwardReturn(target), notice: 'account-created' };
      await navigate(LOGIN_PATH, { replace: true, state });
    }
  }

  if (user) {
    // The returned-to page gets its own history state back (e.g. its link to the search results).
    return <Navigate to={from} replace state={returnState} />;
  }

  const loginState = forwardReturn(target);
  return (
    <>
      <title>{pageTitle('Create an account')}</title>
      <AuthCard
        title="Create your account"
        description="Join JobBoard to apply for jobs as a candidate or to hire as an employer."
        footer={
          <p>
            Already have an account?{' '}
            <Link to={LOGIN_PATH} state={loginState}>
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
