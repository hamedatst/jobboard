import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { registerAccount } from "../api/auth";
import { ApiError, extractApiErrorMessage } from "../api/client";
import { Alert } from "../components/ui/Alert";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { FormField } from "../components/ui/FormField";
import { LoadingState } from "../components/ui/LoadingState";
import { RoleSelector } from "../components/ui/RoleSelector";
import { useAuth } from "../hooks/useAuth";
import { usePageTitle } from "../hooks/usePageTitle";
import type { UserRole } from "../types/auth";
import { getSafeRedirectTarget, isSafeInternalPath } from "../utils/navigationState";
import { focusFirstInvalidField } from "../utils/focus";
import { validateEmailInput, validateRegistrationPassword } from "../utils/validation";
import styles from "./AuthPage.module.css";

interface RegisterLocationState {
  from?: string;
  backTo?: string;
}

interface FormErrors {
  email: string | null;
  password: string | null;
}

function readRegisterState(state: unknown): RegisterLocationState {
  if (typeof state !== "object" || state === null) {
    return {};
  }
  const record = state as Record<string, unknown>;
  return {
    from: isSafeInternalPath(record.from) ? record.from : undefined,
    backTo: isSafeInternalPath(record.backTo) ? record.backTo : undefined,
  };
}

export function RegisterPage() {
  usePageTitle("Create an Account");

  const { status } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = readRegisterState(location.state);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("Candidate");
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
    const passwordError = validateRegistrationPassword(password);
    setFieldErrors({ email: emailError, password: passwordError });

    if (
      focusFirstInvalidField([
        { id: "register-email", error: emailError },
        { id: "register-password", error: passwordError },
      ])
    ) {
      return;
    }

    setIsSubmitting(true);
    try {
      const createdUser = await registerAccount({
        email: email.trim(),
        password,
        role,
      });

      navigate("/login", {
        replace: true,
        state: {
          registeredEmail: createdUser.email,
          successMessage: `Account created for ${createdUser.email}. Log in to continue.`,
          from: navState.from,
          backTo: navState.backTo,
        },
      });
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 409) {
        setSubmitError(
          extractApiErrorMessage(error, "An account with this email address already exists.")
        );
      } else if (error instanceof ApiError && error.status === 422) {
        setSubmitError(
          extractApiErrorMessage(error, "Please check your registration details and try again.")
        );
      } else {
        setSubmitError("Unable to create your account right now. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.container}>
      <Card aria-labelledby="register-heading" aria-busy={isSubmitting}>
        <div className={styles.header}>
          <h1 id="register-heading" className={styles.title}>
            Create an account
          </h1>
          <p className={styles.subtitle}>
            Register as a Candidate to apply for jobs or as an Employer to publish opportunities.
          </p>
        </div>

        {submitError && (
          <div className={styles.banners}>
            <Alert variant="error" title="Registration failed">
              {submitError}
            </Alert>
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          <FormField
            id="register-email"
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
            id="register-password"
            name="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            hint="Use at least 8 characters."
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

          <RoleSelector value={role} onChange={setRole} disabled={isSubmitting} />

          <Button type="submit" className={styles.submitButton} disabled={isSubmitting}>
            {isSubmitting ? "Creating account…" : "Create account"}
          </Button>
        </form>

        <p className={styles.footer}>
          Already have an account?{" "}
          <Link to="/login" state={{ from: navState.from, backTo: navState.backTo }}>
            Log in
          </Link>
        </p>
      </Card>
    </div>
  );
}
