import { useFormErrors } from "../useFormErrors";
import { Notice } from "../Feedback";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AccountError, login, register, type Role, type Session } from "./api";
import { validateFields } from "./validation";

type Props = {
  registering: boolean;
  switchHref: string;
  email?: string;
  message?: string;
  onRegistered: (email: string) => void;
  onLogin: (session: Session) => void;
};

export default function AccountForm({
  registering,
  switchHref,
  email,
  message,
  onRegistered,
  onLogin,
}: Props) {
  const [role, setRole] = useState<Role>("Candidate");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { errors, hasErrors, clearField } = useFormErrors();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email")).trim();
    const password = String(data.get("password"));
    const invalid = validateFields(email, password, registering);
    setError("");
    if (hasErrors(form, invalid)) return;

    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      if (registering) {
        const user = await register({ email, password, role }, controller.signal);
        if (!controller.signal.aborted) onRegistered(user.email);
      } else {
        const session = await login({ email, password }, controller.signal);
        if (!controller.signal.aborted) onLogin(session);
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof AccountError ? failure.message : "Please try again.");
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <h1>{registering ? "Create an account" : "Welcome back"}</h1>
      <p className="intro">
        {registering ? "Choose how you’ll use JobBoard." : "Log in to your JobBoard account."}
      </p>
      {!registering && message && !error && <Notice informational>{message}</Notice>}
      <form onSubmit={submit} onChange={clearField} noValidate aria-busy={busy}>
        {registering && (
          <fieldset disabled={busy}>
            <legend>Account type</legend>
            <div className="roles">
              {(["Candidate", "Employer"] as const).map((option) => (
                <label key={option}>
                  <input
                    type="radio"
                    name="role"
                    value={option}
                    checked={role === option}
                    onChange={() => setRole(option)}
                  />
                  {option}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="field">
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            required
            defaultValue={email}
            readOnly={busy}
            autoCapitalize="none"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? "email-error" : undefined}
          />
          {errors.email && (
            <span id="email-error" role="alert">
              {errors.email}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            required
            readOnly={busy}
            autoComplete={registering ? "new-password" : "current-password"}
            minLength={registering ? 8 : undefined}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : registering ? "hint" : undefined}
          />
          {errors.password ? (
            <span id="password-error" role="alert">
              {errors.password}
            </span>
          ) : (
            registering && <span id="hint">Use at least 8 characters.</span>
          )}
        </div>
        {error && <div role="alert">{error}</div>}
        <button type="submit" aria-disabled={busy}>
          {busy
            ? registering
              ? "Creating account…"
              : "Logging in…"
            : registering
              ? "Create account"
              : "Log in"}
        </button>
      </form>
      <p className="switch">
        {registering ? (
          <>
            Already have an account? <a href={switchHref}>Log in</a>
          </>
        ) : (
          <>
            New to JobBoard? <a href={switchHref}>Create an account</a>
          </>
        )}
      </p>
    </>
  );
}
