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
import type { UserRole } from "../types/auth";
import type { AuthFlowNavigationState } from "../types/navigation";
import { isValidEmail } from "../utils/format";
import styles from "./AuthPage.module.css";

interface FieldErrors {
  email?: string;
  password?: string;
  role?: string;
}

export function RegisterPage() {
  usePageTitle("Register");
  const { isAuthenticated, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as AuthFlowNavigationState | null) ?? null;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole | "">("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const candidateRoleRef = useRef<HTMLInputElement>(null);

  if (isAuthenticated) {
    const destination =
      locationState?.from &&
      locationState.from !== "/login" &&
      locationState.from !== "/register"
        ? locationState.from
        : "/account";
    return (
      <Navigate
        to={destination}
        replace
        state={locationState?.fromSearch ? { fromSearch: locationState.fromSearch } : undefined}
      />
    );
  }

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    if (!isValidEmail(email)) {
      errors.email = "Enter a valid email address.";
    }
    if (password.length < 8) {
      errors.password = "Password must be at least 8 characters long.";
    }
    if (role !== "Candidate" && role !== "Employer") {
      errors.role = "Select whether you are registering as a Candidate or an Employer.";
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || (role !== "Candidate" && role !== "Employer")) {
      if (errors.email) {
        emailRef.current?.focus();
      } else if (errors.password) {
        passwordRef.current?.focus();
      } else if (errors.role) {
        candidateRoleRef.current?.focus();
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await register({
        email: email.trim(),
        password,
        role,
      });
      navigate("/login", {
        replace: true,
        state: {
          registeredEmail: created.email,
          registeredRole: created.role,
          from: locationState?.from,
          fromSearch: locationState?.fromSearch,
        },
      });
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(error.message);
      } else {
        setFormError("Unable to complete registration. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={styles.container}>
      <Card as="section" ariaLabelledBy="register-heading">
        <div className={styles.header}>
          <h1 id="register-heading" className={styles.title}>
            Create an account
          </h1>
          <p className={styles.subtitle}>
            Register as a Candidate to apply for jobs or as an Employer to publish openings.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className={styles.stack}>
          {formError && (
            <Alert tone="danger" title="Registration failed" message={formError} role="alert" />
          )}

          <FormField
            ref={emailRef}
            id="register-email"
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
            id="register-password"
            name="password"
            type="password"
            label="Password"
            autoComplete="new-password"
            required
            minLength={8}
            hint="Must contain at least 8 characters."
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={fieldErrors.password}
            disabled={isSubmitting}
          />

          <fieldset className={styles.fieldset} disabled={isSubmitting}>
            <legend className={styles.legend}>Account role</legend>
            <div className={styles.roleOptions}>
              <label
                className={`${styles.roleOption} ${
                  role === "Candidate" ? styles.roleOptionSelected : ""
                }`}
              >
                <input
                  ref={candidateRoleRef}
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
                    Browse jobs, submit applications, and track review statuses.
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
                    Publish and manage job openings and review applicants.
                  </span>
                </span>
              </label>
            </div>
            {fieldErrors.role && (
              <p className={styles.fieldError} role="alert">
                {fieldErrors.role}
              </p>
            )}
          </fieldset>

          <Button type="submit" disabled={isSubmitting} className={styles.submitButton}>
            {isSubmitting ? "Creating account..." : "Create account"}
          </Button>
        </form>

        <p className={styles.footerNote}>
          Already have an account?{" "}
          <Link
            to="/login"
            state={
              locationState?.from || locationState?.fromSearch
                ? { from: locationState.from, fromSearch: locationState.fromSearch }
                : undefined
            }
          >
            Log in
          </Link>
        </p>
      </Card>
    </div>
  );
}
