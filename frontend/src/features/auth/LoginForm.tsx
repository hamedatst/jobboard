import { Button } from '../../components/ui/Button';
import { FormErrorAlert } from '../../components/ui/FormErrorAlert';
import { PasswordField } from '../../components/ui/PasswordField';
import { Spinner } from '../../components/ui/Spinner';
import { TextField } from '../../components/ui/TextField';
import { useForm } from '../../hooks/useForm';
import { describeLoginFailure } from './submitErrors';
import { useAuth } from './useAuth';
import { validateLogin, type LoginValues } from './validation';
import styles from './AuthForm.module.css';

/** Email and password form. A successful login updates the authentication state. */
export function LoginForm() {
  const { logIn } = useAuth();
  const { values, fieldErrors, formError, isSubmitting, setValue, handleSubmit } =
    useForm<LoginValues>({
      initialValues: { email: '', password: '' },
      validate: validateLogin,
      submit: async ({ email, password }) => {
        try {
          await logIn({ email: email.trim(), password });
          return undefined;
        } catch (error) {
          return describeLoginFailure(error);
        }
      },
    });

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit}>
      <FormErrorAlert message={formError} />
      <p className={styles.requiredNote}>All fields are required.</p>
      <TextField
        label="Email address"
        name="email"
        type="email"
        autoComplete="username"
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
        autoComplete="current-password"
        required
        value={values.password}
        onChange={(event) => {
          setValue('password', event.target.value);
        }}
        error={fieldErrors.password}
      />
      <Button type="submit" className={styles.submit} icon={isSubmitting ? <Spinner /> : undefined}>
        {isSubmitting ? 'Logging in…' : 'Log in'}
      </Button>
    </form>
  );
}
