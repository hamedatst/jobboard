import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ApiError, extractApiErrorMessage } from "../api/client";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { FormField } from "../components/ui/FormField";
import { LoadingState } from "../components/ui/LoadingState";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import { getSafeRedirectTarget, isSafeInternalPath } from "../utils/navigationState";
import { focusFirstInvalidField } from "../utils/focus";
import { validateEmailInput, validateLoginPassword } from "../utils/validation";
import styles from "./AuthPage.module.css";

interface LoginLocationState {
  registeredEmail?: string;
  successMessage?: string;
  notice?: string;
  from?: string;
  backTo?: string;
}

interface FormErrors {
  email: string | null;
  password: string | null;
}

function readLocationState(state: unknown): LoginLocationState {
  if (typeof state !== "object" || state === null) {
    return {};
  }
  const record = state as Record<string, unknown>;
  return {
    registeredEmail:
      typeof record.registeredEmail === "string" ? record.registeredEmail : undefined,
    successMessage: typeof record.successMessage === "string" ? record.successMessage : undefined,
    notice: typeof record.notice === "string" ? record.notice : undefined,
    from: isSafeInternalPath(record.from) ? record.from : undefined,
    backTo: isSafeInternalPath(record.backTo) ? record.backTo : undefined,
  };
}

export function LoginPage() {
  usePageTitle("Log In");

  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = readLocationState(location.state);

  const [email, setEmail] = useState(navState.registeredEmail ?? "");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({
    email: null,
    password: null,
  });
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (status === "loading") {
    return (
      <div className={styles.container}>
        <LoadingState label="Checking existing session" message="Checking your session…" />
      </div>
    );
  }

  if (status === "authenticated") {
    return (
      <Navigate
        to={getSafeRedirectTarget(navState.from, "/account")}
        replace
        state={navState.backTo ? { backTo: navState.backTo } : undefined}
      />
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const emailError = validateEmailInput(email);
    const passwordError = validateLoginPassword(password);
    setFieldErrors({ email: emailError, password: passwordError });

    if (
      focusFirstInvalidField([
        { id: "login-email", error: emailError },
        { id: "login-password", error: passwordError },
      ])
    ) {
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        email: email.trim(),
        password,
      });
      navigate(getSafeRedirectTarget(navState.from, "/account"), {
        replace: true,
        state: navState.backTo ? { backTo: navState.backTo } : undefined,
      });
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 401) {
        setSubmitError(extractApiErrorMessage(error, "Invalid email or password."));
      } else if (error instanceof ApiError && error.status === 422) {
        setSubmitError(
          extractApiErrorMessage(error, "Please check your login details and try again.")
        );
      } else {
        setSubmitError("Unable to sign in right now. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.container}>
      <Card aria-labelledby="login-heading" aria-busy={isSubmitting}>
        <div className={styles.header}>
          <h1 id="login-heading" className={styles.title}>
            Log in to JobBoard
          </h1>
          <p className={styles.subtitle}>
            Sign in with your registered email address and password.
          </p>
        </div>

        {(navState.successMessage || navState.notice || submitError) && (
          <div className={styles.banners}>
            {navState.successMessage && !submitError && (
              <Alert variant="success" title="Registration complete">
                {navState.successMessage}
              </Alert>
            )}
            {navState.notice && !submitError && (
              <Alert variant="info">{navState.notice}</Alert>
            )}
            {submitError && (
              <Alert variant="error" title="Sign in failed">
                {submitError}
              </Alert>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          <FormField
            id="login-email"
            name="email"
            label="Email address"
            type="email"
            autoComplete="email"
            placeholder="name@example.com"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              if (fieldErrors.email) {
                setFieldErrors((prev) => ({ ...prev, email: null }));
              }
            }}
            error={fieldErrors.email}
            disabled={isSubmitting}
            required
          />

          <FormField
            id="login-password"
            name="password"
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              if (fieldErrors.password) {
                setFieldErrors((prev) => ({ ...prev, password: null }));
              }
            }}
            error={fieldErrors.password}
            disabled={isSubmitting}
            allowPasswordToggle
            required
          />

          <Button type="submit" className={styles.submitButton} disabled={isSubmitting}>
            {isSubmitting ? "Signing in…" : "Log in"}
          </Button>
        </form>

        <p className={styles.footer}>
          New to JobBoard?{" "}
          <Link to="/register" state={{ from: navState.from, backTo: navState.backTo }}>
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}
