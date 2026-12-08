import { useState, type FormEvent } from "react";
import { submitApplication } from "./api";
import { validateSubmission, type Access } from "./model";
import { useApplicationAction } from "./useApplicationAction";

export default function ApplicationForm({ jobId, token, logout }: Access & { jobId: number }) {
  const { busy, error, run } = useApplicationAction(logout);
  const [submitted, setSubmitted] = useState(false);
  const [errors, setErrors] = useState<ReturnType<typeof validateSubmission>>({});

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const fields = {
      cover_letter: String(data.get("cover_letter") ?? "").trim(),
      resume_url: String(data.get("resume_url") ?? "").trim() || null,
    };
    const invalid = validateSubmission(fields);
    setErrors(invalid);
    const first = Object.keys(invalid)[0];
    if (first) {
      form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    const saved = await run((signal) => submitApplication(jobId, fields, token, signal));
    if (saved) setSubmitted(true);
  }

  if (submitted || error?.conflict === "already_applied")
    return (
      <div className="job-card application-result">
        <p role="status" className="notice">
          {submitted ? "Application submitted." : "You’ve already applied for this job."}
        </p>
        <a href="#/me/applications">View my applications</a>
      </div>
    );
  if (error?.conflict === "job_closed" || error?.status === 404)
    return <p role="alert">This job is no longer accepting applications.</p>;

  return (
    <form className="job-card job-form" onSubmit={submit} noValidate aria-labelledby="apply-title">
      <h2 id="apply-title">Apply for this job</h2>
      <div className="field">
        <label htmlFor="letter">Cover letter</label>
        <textarea
          id="letter"
          rows={6}
          name="cover_letter"
          required
          readOnly={busy}
          aria-invalid={!!errors.cover_letter}
          aria-describedby="letter-help"
        />
        <span id="letter-help" role={errors.cover_letter ? "alert" : undefined}>
          {errors.cover_letter ?? "Write 20–1,000 characters."}
        </span>
      </div>
      <div className="field">
        <label htmlFor="resume">Résumé URL (optional)</label>
        <input
          id="resume"
          name="resume_url"
          type="url"
          readOnly={busy}
          placeholder="https://example.com/resume"
          aria-invalid={!!errors.resume_url}
          aria-describedby="resume-help"
        />
        <span id="resume-help" role={errors.resume_url ? "alert" : undefined}>
          {errors.resume_url ?? "Use an HTTP or HTTPS link the employer can open."}
        </span>
      </div>
      {error && <div role="alert">{error.message}</div>}
      <div className="job-actions">
        <button type="submit" disabled={busy}>
          {busy ? "Submitting…" : "Submit application"}
        </button>
      </div>
    </form>
  );
}
