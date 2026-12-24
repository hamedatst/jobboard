import { Link, Navigate, useLocation, useNavigate } from 'react-router';

import { ACCOUNT_CREATED_LOGIN_NOTICE, ACCOUNT_CREATED_NOTICE } from '../../auth/messages';
import { useAuth } from '../../auth/useAuth';
import {
  PASSWORD_MIN_LENGTH,
  validateRegistration,
  type RegistrationValues,
} from '../../auth/validation';
import { Alert } from '../../components/feedback/Alert';
import { LoadingState } from '../../components/feedback/LoadingState';
import { ChoiceGroup, type ChoiceOption } from '../../components/forms/ChoiceGroup';
import { PasswordField } from '../../components/forms/PasswordField';
import { TextField } from '../../components/forms/TextField';
import { Button } from '../../components/ui/Button';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { useForm } from '../../hooks/useForm';
import {
  forwardedReturnState,
  redirectTarget,
  redirectTargetState,
  type AppLocationState,
} from '../../navigation/locationState';
import type { Role } from '../../types/user';
import styles from './AuthForm.module.css';
import { AuthLayout } from './AuthLayout';

const INITIAL_VALUES: RegistrationValues = { email: '', password: '', role: null };

const ROLE_OPTIONS: readonly ChoiceOption<Role>[] = [
  {
    value: 'Candidate',
    label: 'Candidate',
    description: 'Find jobs, apply with a cover letter and follow your applications.',
  },
  {
    value: 'Employer',
    label: 'Employer',
    description: 'Publish job openings and review the people who apply.',
  },
];

export function RegisterPage() {
  useDocumentTitle('Create account');
  const { state, register, logIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const target = redirectTarget(location.state);
  // Restores where the target page was opened from, e.g. a job's search results.
  const targetState = redirectTargetState(location.state);
  const returnState = forwardedReturnState(location.state);

  const form = useForm({
    initialValues: INITIAL_VALUES,
    validate: validateRegistration,
    onSubmit: async ({ email, password, role }) => {
      if (role === null) {
        return; // Excluded by validation.
      }
      const credentials = { email: email.trim(), password };
      await register({ ...credentials, role });
      try {
        await logIn(credentials);
      } catch {
        // The account exists; let the user log in on the login page.
        const loginState: AppLocationState = {
          ...returnState,
          notice: ACCOUNT_CREATED_LOGIN_NOTICE,
        };
        await navigate('/login', { replace: true, state: loginState });
        return;
      }
      const nextState: AppLocationState = { ...targetState, notice: ACCOUNT_CREATED_NOTICE };
      await navigate(target, { replace: true, state: nextState });
    },
    // A duplicate email address (409) belongs to the email field.
    fieldErrorsFromApi: (error) => (error.status === 409 ? { email: error.message } : undefined),
  });

  if (state.status === 'restoring') {
    return <LoadingState label="Checking your session…" />;
  }
  // Opened while already logged in: continue to the target page.
  if (state.status === 'authenticated' && form.submitCount === 0) {
    return <Navigate to={target} replace state={targetState} />;
  }

  return (
    <AuthLayout
      title="Create your account"
      description="Join JobBoard as a candidate looking for work or as an employer hiring for open roles."
      footer={
        <>
          Already have an account?{' '}
          {/* Replaces this page: logging in and registering are alternatives. */}
          <Link to="/login" replace state={returnState}>
            Log in
          </Link>
        </>
      }
    >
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
          autoComplete="new-password"
          hint={`Use at least ${String(PASSWORD_MIN_LENGTH)} characters.`}
          required
          value={form.values.password}
          error={form.errors.password}
          onChange={(event) => {
            form.setValue('password', event.target.value);
          }}
        />
        <ChoiceGroup
          legend="Account type"
          name="role"
          options={ROLE_OPTIONS}
          value={form.values.role}
          error={form.errors.role}
          required
          onChange={(role) => {
            form.setValue('role', role);
          }}
        />
        <Button type="submit" fullWidth isLoading={form.isSubmitting} className={styles.submit}>
          {form.isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
    </AuthLayout>
  );
}
