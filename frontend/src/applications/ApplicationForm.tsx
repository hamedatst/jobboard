import { useFormErrors } from "../useFormErrors";
import { ArrowRight, Send } from "lucide-react";
import { Notice } from "../Feedback";
import LongTextField from "../LongTextField";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { submitApplication } from "./api";
import { validateSubmission, type Access } from "./model";
import { useMutation } from "../useMutation";

export default function ApplicationForm({ jobId, token, logout }: Access & { jobId: number }) {
  const { busy, error, run, clearError } = useMutation(logout);
  const [submitted, setSubmitted] = useState(false);
  const { errors, hasErrors, clearField } = useFormErrors();

  const result = useRef<HTMLDivElement>(null);
  useEffect(() => {
    result.current?.focus();
  }, [submitted, error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    clearError();
    const form = event.currentTarget;
    const data = new FormData(form);
    const fields = {
      cover_letter: String(data.get("cover_letter") ?? "").trim(),
      resume_url: String(data.get("resume_url") ?? "").trim() || null,
    };
    if (hasErrors(form, validateSubmission(fields))) return;
    const saved = await run((signal) => submitApplication(jobId, fields, token, signal));
    if (saved) setSubmitted(true);
  }

  const closed = error?.conflict === "job_closed" || error?.status === 404;
  if (submitted || error?.conflict === "already_applied" || closed)
    return (
      <div className="job-card application-result" ref={result} tabIndex={-1}>
        {closed ? (
          <p role="alert">This job is no longer accepting applications.</p>
        ) : (
          <Notice>
            {submitted ? "Application submitted." : "You’ve already applied for this job."}
          </Notice>
        )}
        <a href={closed ? "#/jobs" : "#/me/applications"}>
          {closed ? "Find other jobs" : "View my applications"}{" "}
          <ArrowRight size={17} aria-hidden="true" />
        </a>
      </div>
    );

  return (
    <form
      className="job-card application-form"
      onSubmit={submit}
      onChange={clearField}
      noValidate
      aria-labelledby="apply-title"
      aria-busy={busy}
    >
      <h2 id="apply-title">Apply for this job</h2>
      <LongTextField
        name="cover_letter"
        label="Cover letter"
        hint="20–1,000 characters"
        max={1000}
        error={errors.cover_letter}
        readOnly={busy}
      />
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
          <Send size={17} aria-hidden="true" />
          {busy ? "Submitting…" : "Submit application"}
        </button>
      </div>
    </form>
  );
}
