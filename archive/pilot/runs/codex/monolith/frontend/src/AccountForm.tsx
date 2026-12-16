import { useState, type FormEvent } from "react";
import { apiRequest, RequestError, saveSession, type Session, type User } from "./auth";

export function AccountForm({ register }: { register: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = register ? "Create account" : "Log in";
  const job = new URLSearchParams(location.search).get("job");
  const jobQuery = job && /^\d+$/.test(job) ? new URLSearchParams({ job }) : new URLSearchParams();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const options = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(form)),
    };
    try {
      if (register) {
        await apiRequest<User>("auth/register", options);
        jobQuery.set("registered", "1");
        window.location.replace(`/login?${jobQuery}`);
      } else {
        saveSession(await apiRequest<Session>("auth/login", options));
        window.location.replace(jobQuery.has("job") ? `/jobs/${job}` : "/account");
      }
    } catch (reason) {
      setError(reason instanceof RequestError ? reason.message : "Could not complete the request. Please try again.");
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>{title}</h1>
      <section>
        {!register && new URLSearchParams(location.search).has("registered") &&
          <p role="status">Account created. Log in to continue.</p>}
        <form onSubmit={submit}>
          <label>Email address<input name="email" type="email" autoComplete="email" required /></label>
          <label>Password
            <input name="password" type="password" required minLength={register ? 8 : undefined}
              autoComplete={register ? "new-password" : "current-password"}
              aria-describedby={register ? "password-hint" : undefined} />
          </label>
          {register && <>
            <small id="password-hint">Use at least eight characters.</small>
            <label>Account role
              <select name="role" defaultValue="" required>
                <option value="" disabled>Choose your role</option>
                <option>Candidate</option>
                <option>Employer</option>
              </select>
            </label>
          </>}
          {error && <p role="alert">{error}</p>}
          <button type="submit" className="primary" disabled={busy}>{title}</button>
        </form>
        <p className="form-link">{register
          ? <>Already have an account? <a href={jobQuery.size ? `/login?${jobQuery}` : "/login"}>Log in</a></>
          : <>New to JobBoard? <a href={jobQuery.size ? `/register?${jobQuery}` : "/register"}>Create account</a></>}</p>
      </section>
    </main>
  );
}
