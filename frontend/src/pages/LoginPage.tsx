import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";

import { ApiError } from "../api/client";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { FormField } from "../components/ui/FormField";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import type { AuthFlowNavigationState } from "../types/navigation";
import { isValidEmail } from "../utils/format";
import styles from "./AuthPage.module.css";

interface FieldErrors {
  email?: string;
  password?: string;
}

export function LoginPage() {
  usePageTitle("Log in");
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as AuthFlowNavigationState | null) ?? null;

  const [email, setEmail] = useState(locationState?.registeredEmail ?? "");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const destination =
    locationState?.from &&
    locationState.from !== "/login" &&
    locationState.from !== "/register"
      ? locationState.from
      : "/account";
  const destinationState = locationState?.fromSearch
    ? { fromSearch: locationState.fromSearch }
    : undefined;

  if (isAuthenticated) {
    return <Navigate to={destination} replace state={destinationState} />;
  }

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    if (!isValidEmail(email)) {
      errors.email = "Enter a valid email address.";
    }
    if (!password) {
      errors.password = "Enter your password.";
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.email) {
        emailRef.current?.focus();
      } else if (errors.password) {
        passwordRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    try {
      await login({
        email: email.trim(),
        password,
      });
      navigate(destination, {
        replace: true,
        state: destinationState,
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("Unable to sign in right now. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.container}>
      <Card as="section" ariaLabelledBy="login-heading">
        <div className={styles.header}>
          <h1 id="login-heading" className={styles.title}>
            Log in to JobBoard
          </h1>
          <p className={styles.subtitle}>
            Sign in with your registered email address and password.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className={styles.stack}>
          {locationState?.registeredEmail && (
            <Alert
              tone="success"
              title="Account created"
              message={`Your ${locationState.registeredRole ?? ""} account for ${locationState.registeredEmail} is ready. Sign in below to continue.`}
              role="status"
            />
          )}

          {locationState?.loggedOut && (
            <Alert
              tone="info"
              title="Signed out"
              message="Your access token and local session have been cleared."
              role="status"
            />
          )}

          {locationState?.reason === "auth_required" && (
            <Alert
              tone="info"
              title="Sign in required"
              message="Please log in to view the requested protected page."
              role="status"
            />
          )}

          {formError && (
            <Alert tone="danger" title="Sign in failed" message={formError} role="alert" />
          )}

          <FormField
            ref={emailRef}
            id="login-email"
            name="email"
            type="email"
            label="Email address"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            error={fieldErrors.email}
            disabled={isSubmitting}
          />

          <FormField
            ref={passwordRef}
            id="login-password"
            name="password"
            type="password"
            label="Password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
            disabled={isSubmitting}
          />

          <Button type="submit" disabled={isSubmitting} className={styles.submitButton}>
            {isSubmitting ? "Signing in..." : "Log in"}
          </Button>
        </form>

        <p className={styles.footerNote}>
          New to JobBoard?{" "}
          <Link
            to="/register"
            state={
              locationState?.from || locationState?.fromSearch
                ? { from: locationState.from, fromSearch: locationState.fromSearch }
                : undefined
            }
          >
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}
