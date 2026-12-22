import { PasswordField } from '../../components/form/PasswordField';
import { TextField } from '../../components/form/TextField';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useValidatedForm } from '../../forms/useValidatedForm';
import type { Credentials } from '../../types/auth';
import styles from './AuthForm.module.css';
import { type LoginField, MESSAGES, validateLogin } from './validation';

const FIELDS: readonly LoginField[] = ['email', 'password'];
const SERVER_FIELD_MESSAGES: Record<LoginField, string> = {
  email: MESSAGES.emailRequired,
  password: MESSAGES.passwordRequired,
};

interface LoginFormProps {
  onSubmit: (credentials: Credentials) => Promise<unknown>;
}

export function LoginForm({ onSubmit }: LoginFormProps) {
  const form = useValidatedForm({
    initialValues: { email: '', password: '' },
    fields: FIELDS,
    validate: validateLogin,
    serverFieldMessages: SERVER_FIELD_MESSAGES,
    onSubmit: ({ email, password }: Credentials) => onSubmit({ email: email.trim(), password }),
  });

  return (
    <form className={styles.form} noValidate onSubmit={form.handleSubmit}>
      {form.formError && <Alert tone="error" title={form.formError} />}
      <TextField
        ref={form.fieldRef('email')}
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={form.values.email}
        onValueChange={(value) => {
          form.setValue('email', value);
        }}
        error={form.errors.email}
      />
      <PasswordField
        ref={form.fieldRef('password')}
        label="Password"
        name="password"
        autoComplete="current-password"
        required
        value={form.values.password}
        onValueChange={(value) => {
          form.setValue('password', value);
        }}
        error={form.errors.password}
      />
      <Button
        type="submit"
        className={styles.submit}
        isLoading={form.isSubmitting}
        loadingText="Signing in…"
      >
        Sign in
      </Button>
    </form>
  );
}
