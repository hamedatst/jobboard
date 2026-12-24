import { PasswordField } from '../../components/form/PasswordField';
import { RadioCardGroup, type RadioCardOption } from '../../components/form/RadioCardGroup';
import { TextField } from '../../components/form/TextField';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useValidatedForm } from '../../forms/useValidatedForm';
import { ROLES, type Registration, type Role } from '../../types/auth';
import styles from './AuthForm.module.css';
import { ROLE_DESCRIPTIONS } from './roles';
import {
  MESSAGES,
  PASSWORD_MIN_LENGTH,
  type RegistrationDraft,
  type RegistrationField,
  validateRegistration,
} from './validation';

const FIELDS: readonly RegistrationField[] = ['email', 'password', 'role'];
const SERVER_FIELD_MESSAGES: Record<RegistrationField, string> = {
  email: MESSAGES.emailInvalid,
  password: MESSAGES.passwordLength,
  role: MESSAGES.roleRequired,
};
const ROLE_OPTIONS: readonly RadioCardOption<Role>[] = ROLES.map((role) => ({
  value: role,
  label: role,
  description: ROLE_DESCRIPTIONS[role],
}));
const INITIAL_VALUES: RegistrationDraft = { email: '', password: '', role: null };

interface RegisterFormProps {
  onSubmit: (registration: Registration) => Promise<unknown>;
}

export function RegisterForm({ onSubmit }: RegisterFormProps) {
  const form = useValidatedForm({
    initialValues: INITIAL_VALUES,
    fields: FIELDS,
    validate: validateRegistration,
    serverFieldMessages: SERVER_FIELD_MESSAGES,
    onSubmit: async ({ email, password, role }: RegistrationDraft) => {
      if (role) {
        await onSubmit({ email: email.trim(), password, role });
      }
    },
  });

  return (
    <form className={styles.form} noValidate onSubmit={form.handleSubmit}>
      {form.formError && <Alert tone="error" title={form.formError} />}
      <TextField
        ref={form.fieldRef('email')}
        label="Email address"
        hint="You’ll use it to sign in."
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
        hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        name="password"
        autoComplete="new-password"
        required
        value={form.values.password}
        onValueChange={(value) => {
          form.setValue('password', value);
        }}
        error={form.errors.password}
      />
      <RadioCardGroup
        ref={form.fieldRef('role')}
        legend="Account type"
        name="role"
        options={ROLE_OPTIONS}
        value={form.values.role}
        onValueChange={(role) => {
          form.setValue('role', role);
        }}
        error={form.errors.role}
      />
      <Button
        type="submit"
        className={styles.submit}
        isLoading={form.isSubmitting}
        loadingText="Creating account…"
      >
        Create account
      </Button>
    </form>
  );
}
