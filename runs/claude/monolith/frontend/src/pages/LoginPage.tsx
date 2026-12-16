import { Link, Navigate, useLocation } from 'react-router';
import { Alert, type AlertTone } from '../components/ui/Alert';
import { PageLoading } from '../components/feedback/PageLoading';
import { AuthPageLayout } from '../features/auth/AuthPageLayout';
import { LoginForm } from '../features/auth/LoginForm';
import {
  DEFAULT_PATH_AFTER_LOGIN,
  forwardReturnTarget,
  readLoginPageState,
  type LoginNotice,
  type LoginPageState,
} from '../features/auth/navigationState';
import { useAuth } from '../features/auth/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

interface Notice {
  tone: AlertTone;
  title: string;
  description: string;
}

const NOTICES: Record<LoginNotice, Notice> = {
  'logged-out': {
    tone: 'success',
    title: 'You have logged out',
    description: 'Your login was removed from this browser. Log in again to continue.',
  },
  expired: {
    tone: 'warning',
    title: 'Your login has expired',
    description: 'For your security, logins expire after a while. Log in again to continue.',
  },
  'account-created': {
    tone: 'success',
    title: 'Your account has been created',
    description: 'Log in with your email address and password to continue.',
  },
};

const LOGIN_REQUIRED: Notice = {
  tone: 'info',
  title: 'Log in to continue',
  description: 'You need to be logged in to view that page.',
};

export function LoginPage() {
  useDocumentTitle('Log in');
  const { state } = useAuth();
  const location = useLocation();
  const { from, fromState, notice } = readLoginPageState(location.state);

  if (state.status === 'authenticated') {
    return (
      <Navigate to={from ?? DEFAULT_PATH_AFTER_LOGIN} replace state={fromState ?? undefined} />
    );
  }
  if (state.status === 'restoring') {
    return <PageLoading title="Log in" label="Checking your login…" />;
  }

  const message = notice ? NOTICES[notice] : from ? LOGIN_REQUIRED : null;
  const registrationState: LoginPageState = forwardReturnTarget({ from, fromState });

  return (
    <AuthPageLayout
      title="Log in"
      description="Welcome back to JobBoard."
      notice={
        message ? (
          <Alert tone={message.tone} title={message.title} role="status">
            <p>{message.description}</p>
          </Alert>
        ) : null
      }
      footer={
        <>
          New to JobBoard?{' '}
          <Link to="/register" state={registrationState}>
            Create an account
          </Link>
        </>
      }
    >
      <LoginForm />
    </AuthPageLayout>
  );
}
