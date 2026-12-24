import { Link, Navigate, useLocation, useNavigate } from 'react-router';

import type { AuthState } from '../../auth/AuthContext';
import {
  LOGGED_IN_NOTICE,
  LOGIN_REQUIRED_MESSAGE,
  SESSION_ENDED_MESSAGE,
} from '../../auth/messages';
import { useAuth } from '../../auth/useAuth';
import { validateLogin, type LoginValues } from '../../auth/validation';
import { Alert } from '../../components/feedback/Alert';
import { LoadingState } from '../../components/feedback/LoadingState';
import { PasswordField } from '../../components/forms/PasswordField';
import { TextField } from '../../components/forms/TextField';
import { Button } from '../../components/ui/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useForm } from '../../hooks/useForm';
import {
  forwardedReturnState,
  isLoginRequired,
  redirectTarget,
  redirectTargetState,
  type AppLocationState,
} from '../../navigation/locationState';
import styles from './AuthForm.module.css';
import { AuthLayout } from './AuthLayout';

const INITIAL_VALUES: LoginValues = { email: '', password: '' };

/** Explains why the login page is shown, if it was not opened directly. */
function reasonForLogin(state: AuthState, locationState: unknown): string | undefined {
  if (state.status === 'anonymous' && state.sessionEnded) {
    return SESSION_ENDED_MESSAGE;
  }
  return isLoginRequired(locationState) ? LOGIN_REQUIRED_MESSAGE : undefined;
}

export function LoginPage() {
  useDocumentTitle('Log in');
  const { state, logIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const target = redirectTarget(location.state);
  // Restores where the target page was opened from, e.g. a job's search results.
  const targetState = redirectTargetState(location.state);

  const form = useForm({
    initialValues: INITIAL_VALUES,
    validate: validateLogin,
    onSubmit: async ({ email, password }) => {
      await logIn({ email: email.trim(), password });
      const nextState: AppLocationState = { ...targetState, notice: LOGGED_IN_NOTICE };
      await navigate(target, { replace: true, state: nextState });
    },
  });

  if (state.status === 'restoring') {
    return <LoadingState label="Checking your session…" />;
  }
  // Opened while already logged in: continue to the target page.
  if (state.status === 'authenticated' && form.submitCount === 0) {
    return <Navigate to={target} replace state={targetState} />;
  }

  const reason = reasonForLogin(state, location.state);
  const registerState = forwardedReturnState(location.state);

  return (
    <AuthLayout
      title="Log in"
      description="Welcome back. Enter the email address and password of your JobBoard account."
      footer={
        <>
          New to JobBoard?{' '}
          {/* Replaces this page: logging in and registering are alternatives. */}
          <Link to="/register" replace state={registerState}>
            Create an account
          </Link>
        </>
      }
    >
      {reason && <Alert variant="info">{reason}</Alert>}
      <form className={styles.form} noValidate onSubmit={form.handleSubmit}>
        {form.formError && (
          <Alert variant="error">
            {form.formError}
          </Alert>
        )}
        <TextField
          label="Email address"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          spellCheck={false}
          required
          value={form.values.email}
          error={form.errors.email}
          onChange={(event) => {
            form.setValue('email', event.target.value);
          }}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          required
          value={form.values.password}
          error={form.errors.password}
          onChange={(event) => {
            form.setValue('password', event.target.value);
          }}
        />
        <Button type="submit" fullWidth isLoading={form.isSubmitting} className={styles.submit}>
          {form.isSubmitting ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
    </AuthLayout>
  );
}
