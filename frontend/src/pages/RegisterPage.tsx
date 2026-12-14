import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import styles from "../components/AuthForm.module.css";
import { useAuth } from "../hooks/useAuth";
import type { UserRole } from "../types/auth";

interface RegisterLocationState {
  from?: string;
  fromSearch?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function RegisterPage() {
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
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (status === "authenticated") {
    return <Navigate to="/account" replace />;
  }

  const validate = (): boolean => {
    const trimmedEmail = email.trim();
    let valid = true;

    if (!trimmedEmail) {
      setEmailError("Email address is required.");
      valid = false;
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setEmailError("Enter a valid email address.");
      valid = false;
    } else {
      setEmailError(null);
    }

    if (password.length < 8) {
      setPasswordError("Password must be at least 8 characters.");
      valid = false;
    } else if (password.trim().length === 0) {
      setPasswordError("Password cannot be blank.");
      valid = false;
    } else {
      setPasswordError(null);
    }

    return valid;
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
      <section className={styles.card} aria-labelledby="register-heading">
        <header className={styles.header}>
          <h1 id="register-heading" className={styles.title}>
            Create your JobBoard account
          </h1>
          <p className={styles.subtitle}>
            Register as a Candidate to apply for positions or as an Employer to post jobs.
          </p>
        </header>

        {formError && (
          <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
            {formError}
          </div>
        )}

        <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="register-email">
              Email address
            </label>
            <input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              className={styles.input}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={emailError !== null}
              aria-describedby={emailError ? "register-email-error" : undefined}
              disabled={isSubmitting}
            />
            {emailError && (
              <p id="register-email-error" className={styles.fieldError}>
                {emailError}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="register-password">
              Password
            </label>
            <div className={styles.inputGroup}>
              <input
                id="register-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={8}
                className={styles.input}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={passwordError !== null}
                aria-describedby={
                  passwordError ? "register-password-hint register-password-error" : "register-password-hint"
                }
                disabled={isSubmitting}
              />
              <button
                type="button"
                className={styles.toggleButton}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-pressed={showPassword}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <p id="register-password-hint" className={styles.hint}>
              Must contain at least 8 characters.
            </p>
            {passwordError && (
              <p id="register-password-error" className={styles.fieldError}>
                {passwordError}
              </p>
            )}
          </div>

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

          <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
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
