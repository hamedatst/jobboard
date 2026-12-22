import { Link, Navigate, useLocation } from 'react-router';

import { Alert } from '../components/ui/Alert';
import { AuthCard } from '../features/auth/AuthCard';
import { LoginForm } from '../features/auth/LoginForm';
import { type AuthNavigationState, readAuthNavigationState } from '../features/auth/redirects';
import { useAuth } from '../features/auth/useAuth';
import { pageTitle } from '../utils/pageTitle';

export function LoginPage() {
  const { user, signIn, sessionEnd } = useAuth();
  const location = useLocation();
  const { from, notice } = readAuthNavigationState(location.state);

  if (user) {
    return <Navigate to={from} replace />;
  }

  const registerState: AuthNavigationState = { from };
  let noticeAlert = null;
  if (notice === 'account-created') {
    noticeAlert = (
      <Alert tone="success" title="Your account was created">
        Sign in with your new account to continue.
      </Alert>
    );
  } else if (sessionEnd === 'signed-out') {
    noticeAlert = (
      <Alert tone="info" title="You’ve signed out">
        Your session was removed from this browser.
      </Alert>
    );
  }

  return (
    <>
      <title>{pageTitle('Sign in')}</title>
      <AuthCard
        title="Sign in"
        description="Welcome back. Sign in to apply for jobs or manage your job postings."
        notice={noticeAlert}
        footer={
          <p>
            New to JobBoard?{' '}
            <Link to="/register" state={registerState}>
              Create an account
            </Link>
          </p>
        }
      >
        <LoginForm onSubmit={signIn} />
      </AuthCard>
    </>
  );
}
