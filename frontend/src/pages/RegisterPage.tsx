import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { PageLoading } from '../components/feedback/PageLoading';
import { AuthPageLayout } from '../features/auth/AuthPageLayout';
import {
  DEFAULT_PATH_AFTER_LOGIN,
  forwardReturnTarget,
  readLoginPageState,
  readPreselectedAccountType,
  type AccountPageState,
  type LoginPageState,
} from '../features/auth/navigationState';
import { RegistrationForm } from '../features/auth/RegistrationForm';
import { useAuth } from '../features/auth/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function RegisterPage() {
  useDocumentTitle('Create an account');
  const { state } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { from, fromState } = readLoginPageState(location.state);
  const [isNewAccount, setIsNewAccount] = useState(false);

  if (state.status === 'authenticated') {
    const welcomeState: AccountPageState = { welcome: true };
    return (
      <Navigate
        to={from ?? DEFAULT_PATH_AFTER_LOGIN}
        replace
        state={isNewAccount ? { ...fromState, ...welcomeState } : (fromState ?? undefined)}
      />
    );
  }
  if (state.status === 'restoring') {
    return <PageLoading title="Create an account" label="Checking your login…" />;
  }

  const loginState: LoginPageState = forwardReturnTarget({ from, fromState });

  return (
    <AuthPageLayout
      title="Create your account"
      description="Join JobBoard to find your next role or to hire your next colleague."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" state={loginState}>
            Log in
          </Link>
        </>
      }
    >
      <RegistrationForm
        initialRole={readPreselectedAccountType(location.state)}
        onRegistered={() => {
          setIsNewAccount(true);
        }}
        onAutomaticLoginFailed={() => {
          const state: LoginPageState = { ...loginState, notice: 'account-created' };
          void navigate('/login', { replace: true, state });
        }}
      />
    </AuthPageLayout>
  );
}
