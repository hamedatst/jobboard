import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiClientError } from "../api/client";
import styles from "../components/AuthForm.module.css";
import { useAuth } from "../hooks/useAuth";

interface LoginLocationState {
  from?: string;
  fromSearch?: string;
  notice?: string;
  registeredEmail?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getSafeRedirectTarget(rawFrom: string | undefined): string {
  if (!rawFrom || !rawFrom.startsWith("/") || rawFrom.startsWith("//")) {
    return "/account";
  }
  return rawFrom;
}

export function LoginPage() {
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
  const [showPassword, setShowPassword] = useState(false);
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

    if (!password) {
      setPasswordError("Password is required.");
      valid = false;
    } else {
      setPasswordError(null);
    }

    return valid;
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
      <section className={styles.card} aria-labelledby="login-heading">
        <header className={styles.header}>
          <h1 id="login-heading" className={styles.title}>
            Sign in to JobBoard
          </h1>
          <p className={styles.subtitle}>
            Access your Candidate or Employer account with your registered credentials.
          </p>
        </header>

        {noticeText && !formError && (
          <div
            className={`${styles.banner} ${
              noticeIsSuccess ? styles.bannerSuccess : styles.bannerInfo
            }`}
            role="status"
            aria-live="polite"
          >
            {noticeText}
          </div>
        )}

        {formError && (
          <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
            {formError}
          </div>
        )}

        <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-email">
              Email address
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              className={styles.input}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={emailError !== null}
              aria-describedby={emailError ? "login-email-error" : undefined}
              disabled={isSubmitting}
            />
            {emailError && (
              <p id="login-email-error" className={styles.fieldError}>
                {emailError}
              </p>
            )}
          </div>

          <div className={styles.field}>
            <label className={styles.label} htmlFor="login-password">
              Password
            </label>
            <div className={styles.inputGroup}>
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                required
                className={styles.input}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={passwordError !== null}
                aria-describedby={passwordError ? "login-password-error" : undefined}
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
            {passwordError && (
              <p id="login-password-error" className={styles.fieldError}>
                {passwordError}
              </p>
            )}
          </div>

          <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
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
