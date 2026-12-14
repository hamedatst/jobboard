import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import styles from "../components/AuthForm.module.css";
import { PasswordField } from "../components/PasswordField";
import { StatusBanner } from "../components/StatusBanner";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ui from "../styles/ui.module.css";
import type { UserRole } from "../types/auth";
import { getSafeRedirectTarget } from "../utils/navigation";
import {
  PASSWORD_MIN_LENGTH,
  focusFirstField,
  validateEmail,
  validateRegistrationPassword,
} from "../utils/validation";

interface RegisterLocationState {
  from?: string;
  fromSearch?: string;
}

export function RegisterPage() {
  useDocumentTitle("Create Account");
  const { status, register } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const locationState = (location.state as RegisterLocationState | null) ?? null;
  const preservedAuthState = {
    ...(locationState?.from ? { from: locationState.from } : {}),
    ...(locationState?.fromSearch ? { fromSearch: locationState.fromSearch } : {}),
  };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("Candidate");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (status === "authenticated") {
    return (
      <Navigate
        to={getSafeRedirectTarget(locationState?.from)}
        replace
        state={locationState?.fromSearch ? { fromSearch: locationState.fromSearch } : undefined}
      />
    );
  }

  const validate = (): boolean => {
    const nextEmailError = validateEmail(email);
    const nextPasswordError = validateRegistrationPassword(password);
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);

    const invalidIds: string[] = [];
    if (nextEmailError) {
      invalidIds.push("register-email");
    }
    if (nextPasswordError) {
      invalidIds.push("register-password");
    }
    if (invalidIds.length > 0) {
      focusFirstField(invalidIds);
      return false;
    }
    return true;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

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
      navigate("/login", {
        replace: true,
        state: {
          ...preservedAuthState,
          registeredEmail: createdUser.email,
          notice: `Account created for ${createdUser.email} (${createdUser.role}). Sign in to continue.`,
        },
      });
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to complete registration right now. Please try again.";
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <section className={`${ui.card} ${styles.card}`} aria-labelledby="register-heading">
        <header className={styles.header}>
          <h1 id="register-heading" className={styles.title}>
            Create your JobBoard account
          </h1>
          <p className={styles.subtitle}>
            Register as a Candidate to apply for positions or as an Employer to post jobs.
          </p>
        </header>

        {formError && <StatusBanner tone="error">{formError}</StatusBanner>}

        <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="register-email">
              Email address
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              className={ui.input}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={emailError !== null}
              aria-describedby={emailError ? "register-email-error" : undefined}
              disabled={isSubmitting}
            />
            {emailError && (
              <p id="register-email-error" className={ui.fieldError}>
                {emailError}
              </p>
            )}
          </div>

          <PasswordField
            id="register-password"
            autoComplete="new-password"
            minLength={PASSWORD_MIN_LENGTH}
            hint="Must contain at least 8 characters."
            value={password}
            onChange={setPassword}
            error={passwordError}
            disabled={isSubmitting}
          />

          <fieldset className={styles.fieldset} disabled={isSubmitting}>
            <legend className={styles.legend}>Account role</legend>
            <div className={styles.roleGrid}>
              <label
                className={`${styles.roleOption} ${
                  role === "Candidate" ? styles.roleOptionSelected : ""
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="Candidate"
                  checked={role === "Candidate"}
                  onChange={() => setRole("Candidate")}
                  className={styles.roleRadio}
                />
                <span className={styles.roleContent}>
                  <span className={styles.roleTitle}>Candidate</span>
                  <span className={styles.roleDescription}>
                    Browse job postings, submit applications, and track status updates.
                  </span>
                </span>
              </label>

              <label
                className={`${styles.roleOption} ${
                  role === "Employer" ? styles.roleOptionSelected : ""
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  value="Employer"
                  checked={role === "Employer"}
                  onChange={() => setRole("Employer")}
                  className={styles.roleRadio}
                />
                <span className={styles.roleContent}>
                  <span className={styles.roleTitle}>Employer</span>
                  <span className={styles.roleDescription}>
                    Publish and manage job postings, review applicants, and update statuses.
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          <button
            type="submit"
            className={`${ui.primaryButton} ${styles.submitButton}`}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className={styles.footerText}>
          Already registered?{" "}
          <Link to="/login" state={preservedAuthState}>
            Sign in
          </Link>
        </p>
      </section>
    </div>
  );
}
