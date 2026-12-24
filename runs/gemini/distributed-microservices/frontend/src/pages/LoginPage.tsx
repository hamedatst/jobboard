import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import { isValidEmail } from '../utils/validation';

interface LoginLocationState {
  from?: string;
  returnTo?: string;
  notice?: string;
  statusMessage?: string;
  registeredEmail?: string;
}

export function LoginPage() {
  usePageTitle('Sign In');
  const { isAuthenticated, isInitializing, login, statusNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = (location.state as LoginLocationState | null) ?? null;
  const successMessage = state?.statusMessage ?? statusNotice;

  const [email, setEmail] = useState<string>(state?.registeredEmail ?? '');
  const [password, setPassword] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  if (!isInitializing && isAuthenticated) {
    return (
      <Navigate
        to={state?.from || '/account'}
        replace
        state={state?.returnTo ? { returnTo: state.returnTo } : undefined}
      />
    );
  }

  function validate(): boolean {
    const errors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!isValidEmail(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }
    if (!password) {
      errors.password = 'Password is required.';
    }
    setFieldErrors(errors);
    if (errors.email) {
      emailInputRef.current?.focus();
      return false;
    }
    if (errors.password) {
      passwordInputRef.current?.focus();
      return false;
    }
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      navigate(state?.from || '/account', {
        replace: true,
        state: state?.returnTo ? { returnTo: state.returnTo } : undefined,
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : 'Unable to sign in right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth-container">
      <Card>
        <div className="auth-header">
          <h1 className="auth-title">Sign in to JobBoard</h1>
          <p className="auth-subtitle">
            Access your Candidate or Employer account with your registered credentials.
          </p>
        </div>

        <div className="form-stack">
          {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

          {!successMessage && state?.notice ? <Alert variant="info">{state.notice}</Alert> : null}

          {submitError ? (
            <Alert variant="error" title="Sign in failed">
              {submitError}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="form-stack">
            <div className="form-field">
              <label htmlFor="login-email" className="form-label">
                Email address
              </label>
              <input
                ref={emailInputRef}
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                className="form-input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                required
              />
              {fieldErrors.email ? (
                <p id="login-email-error" className="form-error" role="alert">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div className="form-field">
              <label htmlFor="login-password" className="form-label">
                Password
              </label>
              <input
                ref={passwordInputRef}
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                className="form-input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                required
              />
              {fieldErrors.password ? (
                <p id="login-password-error" className="form-error" role="alert">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
        </div>

        <div className="auth-footer">
          New to JobBoard?{' '}
          <Link
            to="/register"
            state={
              state?.from || state?.returnTo
                ? { from: state?.from, returnTo: state?.returnTo }
                : undefined
            }
          >
            Create an account
          </Link>
        </div>
      </Card>
    </div>
  );
}
