import { useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import type { UserRole } from '../types/auth';
import { isValidEmail } from '../utils/validation';

interface RegisterLocationState {
  from?: string;
  returnTo?: string;
}

export function RegisterPage() {
  usePageTitle('Create Account');
  const { isAuthenticated, isInitializing, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as RegisterLocationState | null) ?? null;

  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [role, setRole] = useState<UserRole>('Candidate');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  if (!isInitializing && isAuthenticated) {
    return (
      <Navigate
        to={routeState?.from || '/account'}
        replace
        state={routeState?.returnTo ? { returnTo: routeState.returnTo } : undefined}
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
    } else if (password.length < 8) {
      errors.password = 'Password must be at least 8 characters long.';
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
      const createdUser = await register({
        email: email.trim(),
        password,
        role,
      });
      navigate('/login', {
        replace: true,
        state: {
          from: routeState?.from,
          returnTo: routeState?.returnTo,
          registeredEmail: createdUser.email,
          statusMessage: `Account created for ${createdUser.email} (${createdUser.role}). Sign in to continue.`,
        },
      });
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : 'Unable to create your account right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="auth-container">
      <Card>
        <div className="auth-header">
          <h1 className="auth-title">Create your account</h1>
          <p className="auth-subtitle">
            Register as a Candidate to apply for jobs, or as an Employer to publish opportunities.
          </p>
        </div>

        <div className="form-stack">
          {submitError ? (
            <Alert variant="error" title="Registration failed">
              {submitError}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="form-stack">
            <div className="form-field">
              <label htmlFor="register-email" className="form-label">
                Email address
              </label>
              <input
                ref={emailInputRef}
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                className="form-input"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
                aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
                required
              />
              {fieldErrors.email ? (
                <p id="register-email-error" className="form-error" role="alert">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div className="form-field">
              <label htmlFor="register-password" className="form-label">
                Password
              </label>
              <input
                ref={passwordInputRef}
                id="register-password"
                name="password"
                type="password"
                autoComplete="new-password"
                className="form-input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password
                    ? 'register-password-hint register-password-error'
                    : 'register-password-hint'
                }
                minLength={8}
                required
              />
              <p id="register-password-hint" className="form-hint">
                Must contain at least 8 characters.
              </p>
              {fieldErrors.password ? (
                <p id="register-password-error" className="form-error" role="alert">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <fieldset className="role-fieldset">
              <legend>Account role</legend>
              <div className="role-options">
                <label
                  className={
                    role === 'Candidate' ? 'role-option role-option--selected' : 'role-option'
                  }
                >
                  <input
                    type="radio"
                    name="role"
                    value="Candidate"
                    checked={role === 'Candidate'}
                    onChange={() => setRole('Candidate')}
                  />
                  <span>
                    <span className="role-option__title">Candidate</span>
                    <span className="role-option__desc">
                      Browse jobs, submit applications, and track statuses.
                    </span>
                  </span>
                </label>

                <label
                  className={
                    role === 'Employer' ? 'role-option role-option--selected' : 'role-option'
                  }
                >
                  <input
                    type="radio"
                    name="role"
                    value="Employer"
                    checked={role === 'Employer'}
                    onChange={() => setRole('Employer')}
                  />
                  <span>
                    <span className="role-option__title">Employer</span>
                    <span className="role-option__desc">
                      Publish and manage job postings and review applicants.
                    </span>
                  </span>
                </label>
              </div>
            </fieldset>

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating account…' : 'Create account'}
            </Button>
          </form>
        </div>

        <div className="auth-footer">
          Already have an account?{' '}
          <Link
            to="/login"
            state={
              routeState?.from || routeState?.returnTo
                ? { from: routeState?.from, returnTo: routeState?.returnTo }
                : undefined
            }
          >
            Sign in
          </Link>
        </div>
      </Card>
    </div>
  );
}
