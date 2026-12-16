import { registerAccount } from '../../api/auth';
import { Button } from '../../components/ui/Button';
import { ChoiceGroup, type Choice } from '../../components/ui/ChoiceGroup';
import { FormErrorAlert } from '../../components/ui/FormErrorAlert';
import { BriefcaseIcon, UserIcon } from '../../components/ui/icons';
import { PasswordField } from '../../components/ui/PasswordField';
import { Spinner } from '../../components/ui/Spinner';
import { TextField } from '../../components/ui/TextField';
import { useForm } from '../../hooks/useForm';
import type { UserRole } from '../../types/auth';
import { ROLE_DESCRIPTIONS } from './roles';
import { describeRegistrationFailure } from './submitErrors';
import { useAuth } from './useAuth';
import {
  PASSWORD_MIN_LENGTH,
  isUserRole,
  validateRegistration,
  type RegistrationValues,
} from './validation';
import styles from './AuthForm.module.css';

const ROLE_CHOICES: readonly Choice<UserRole>[] = [
  {
    value: 'Candidate',
    label: ROLE_DESCRIPTIONS.Candidate.label,
    description: ROLE_DESCRIPTIONS.Candidate.summary,
    icon: <UserIcon />,
  },
  {
    value: 'Employer',
    label: ROLE_DESCRIPTIONS.Employer.label,
    description: ROLE_DESCRIPTIONS.Employer.summary,
    icon: <BriefcaseIcon />,
  },
];

interface RegistrationFormProps {
  /** Account type selected at the start, e.g. when coming from "Create an employer account". */
  initialRole?: UserRole | null;
  /** Called once the account exists, just before logging in automatically. */
  onRegistered: () => void;
  /** Called if the account was created but the automatic login failed. */
  onAutomaticLoginFailed: () => void;
}

/** Creates an account, then logs in with the same credentials. */
export function RegistrationForm({
  initialRole = null,
  onRegistered,
  onAutomaticLoginFailed,
}: RegistrationFormProps) {
  const { logIn } = useAuth();
  const { values, fieldErrors, formError, isSubmitting, setValue, handleSubmit } =
    useForm<RegistrationValues>({
      initialValues: { role: initialRole ?? '', email: '', password: '' },
      validate: validateRegistration,
      submit: async ({ email, password, role }) => {
        if (!isUserRole(role)) {
          return { fieldErrors: { role: 'Choose an account type.' } };
        }
        const registration = { email: email.trim(), password, role };
        try {
          await registerAccount(registration);
        } catch (error) {
          return describeRegistrationFailure(error);
        }
        onRegistered();
        try {
          await logIn(registration);
        } catch {
          onAutomaticLoginFailed();
        }
        return undefined;
      },
    });

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit}>
      <FormErrorAlert message={formError} />
      <p className={styles.requiredNote}>All fields are required.</p>
      <ChoiceGroup
        legend="Account type"
        name="role"
        choices={ROLE_CHOICES}
        value={values.role}
        onChange={(role) => {
          setValue('role', role);
        }}
        error={fieldErrors.role}
      />
      <TextField
        label="Email address"
        name="email"
        type="email"
        autoComplete="email"
        required
        value={values.email}
        onChange={(event) => {
          setValue('email', event.target.value);
        }}
        error={fieldErrors.email}
      />
      <PasswordField
        label="Password"
        name="password"
        hint={`At least ${String(PASSWORD_MIN_LENGTH)} characters.`}
        autoComplete="new-password"
        required
        value={values.password}
        onChange={(event) => {
          setValue('password', event.target.value);
        }}
        error={fieldErrors.password}
      />
      <Button type="submit" className={styles.submit} icon={isSubmitting ? <Spinner /> : undefined}>
        {isSubmitting ? 'Creating account…' : 'Create account'}
      </Button>
    </form>
  );
}
