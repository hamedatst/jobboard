import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import styles from "../components/AuthForm.module.css";
import { PasswordField } from "../components/PasswordField";
import { StatusBanner } from "../components/StatusBanner";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import ui from "../styles/ui.module.css";
import { getSafeRedirectTarget } from "../utils/navigation";
import { focusFirstField, validateEmail, validateLoginPassword } from "../utils/validation";

interface LoginLocationState {
  from?: string;
  fromSearch?: string;
  notice?: string;
  registeredEmail?: string;
}

export function LoginPage() {
  useDocumentTitle("Sign In");
  const { status, login, sessionNotice, clearSessionNotice } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const locationState = (location.state as LoginLocationState | null) ?? null;
  const redirectTarget = getSafeRedirectTarget(locationState?.from);
  const preservedAuthState = {
    ...(locationState?.from ? { from: locationState.from } : {}),
    ...(locationState?.fromSearch ? { fromSearch: locationState.fromSearch } : {}),
  };

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (status === "authenticated") {
    return (
      <Navigate
        to={redirectTarget}
        replace
        state={locationState?.fromSearch ? { fromSearch: locationState.fromSearch } : undefined}
      />
    );
  }

  const noticeIsSuccess = Boolean(locationState?.registeredEmail);
  const noticeText = noticeIsSuccess
    ? locationState?.notice
    : (sessionNotice ?? locationState?.notice);

  const validate = (): boolean => {
    const nextEmailError = validateEmail(email);
    const nextPasswordError = validateLoginPassword(password);
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);

    const invalidIds: string[] = [];
    if (nextEmailError) {
      invalidIds.push("login-email");
    }
    if (nextPasswordError) {
      invalidIds.push("login-password");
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
    clearSessionNotice();

    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        email: email.trim(),
        password,
      });
      navigate(redirectTarget, {
        replace: true,
        state: locationState?.fromSearch ? { fromSearch: locationState.fromSearch } : undefined,
      });
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to sign in right now. Please try again.";
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={styles.wrapper}>
      <section className={`${ui.card} ${styles.card}`} aria-labelledby="login-heading">
        <header className={styles.header}>
          <h1 id="login-heading" className={styles.title}>
            Sign in to JobBoard
          </h1>
          <p className={styles.subtitle}>
            Access your Candidate or Employer account with your registered credentials.
          </p>
        </header>

        {noticeText && !formError && (
          <StatusBanner tone={noticeIsSuccess ? "success" : "info"} role="status">
            {noticeText}
          </StatusBanner>
        )}

        {formError && <StatusBanner tone="error">{formError}</StatusBanner>}

        <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
          <div className={ui.field}>
            <label className={ui.label} htmlFor="login-email">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              className={ui.input}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={emailError !== null}
              aria-describedby={emailError ? "login-email-error" : undefined}
              disabled={isSubmitting}
            />
            {emailError && (
              <p id="login-email-error" className={ui.fieldError}>
                {emailError}
              </p>
            )}
          </div>

          <PasswordField
            id="login-password"
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            error={passwordError}
            disabled={isSubmitting}
          />

          <button
            type="submit"
            className={`${ui.primaryButton} ${styles.submitButton}`}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Signing in..." : "Log in"}
          </button>
        </form>

        <p className={styles.footerText}>
          Need an account?{" "}
          <Link to="/register" state={preservedAuthState}>
            Create an account
          </Link>
        </p>
      </section>
    </div>
  );
}
