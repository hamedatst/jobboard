import { useState, type FormEvent } from "react";
import { protectedRequest } from "./auth";
import { errorMessage } from "./useResource";

export function ApplicationForm({ jobId }: { jobId: number }) {
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await protectedRequest(`jobs/${jobId}/applications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cover_letter: form.get("cover_letter"), resume_url: form.get("resume_url") || null }),
      });
      setSubmitted(true);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  return <section className="application-form" aria-labelledby="apply-heading">
    <h2 id="apply-heading">Apply for this job</h2>
    {submitted ? <p role="status">Application submitted.</p> : <form onSubmit={submit}>
      <label>Cover letter
        <textarea name="cover_letter" rows={6} required minLength={20} maxLength={1000} aria-describedby="letter-length" />
      </label>
      <small id="letter-length">20–1,000 characters</small>
      <label>Résumé URL (optional)
        <input type="url" name="resume_url" placeholder="https://…" pattern="[Hh][Tt][Tt][Pp][Ss]?://.+" />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>Submit application</button>
    </form>}
    <a href="/me/applications">My applications</a>
  </section>;
}
