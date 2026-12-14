import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { submitApplication } from "../api/applications";
import { ApiClientError } from "../api/client";
import { useAuth } from "../hooks/useAuth";
import type { Application } from "../types/application";
import styles from "./ApplicationForm.module.css";

interface ApplicationFormProps {
  jobId: number;
  jobTitle: string;
}

function isValidHttpUrl(raw: string): boolean {
  if (/\s/.test(raw)) {
    return false;
  }
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function ApplicationForm({ jobId, jobTitle }: ApplicationFormProps) {
  const { accessToken, refreshCurrentUser } = useAuth();

  const [coverLetter, setCoverLetter] = useState("");
  const [resumeUrl, setResumeUrl] = useState("");
  const [coverLetterError, setCoverLetterError] = useState<string | null>(null);
  const [resumeUrlError, setResumeUrlError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedApp, setSubmittedApp] = useState<Application | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const validate = (): boolean => {
    const trimmedLetter = coverLetter.trim();
    const trimmedResume = resumeUrl.trim();
    let valid = true;

    if (trimmedLetter.length < 20 || trimmedLetter.length > 1000) {
      setCoverLetterError("Cover letter must be between 20 and 1,000 characters.");
      valid = false;
    } else {
      setCoverLetterError(null);
    }

    if (trimmedResume.length > 0 && !isValidHttpUrl(trimmedResume)) {
      setResumeUrlError("Résumé URL must be a valid HTTP or HTTPS URL.");
      valid = false;
    } else {
      setResumeUrlError(null);
    }

    return valid;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!validate() || !accessToken) {
      return;
    }

    setIsSubmitting(true);
    try {
      const trimmedResume = resumeUrl.trim();
      const created = await submitApplication(accessToken, jobId, {
        cover_letter: coverLetter.trim(),
        resume_url: trimmedResume.length > 0 ? trimmedResume : null,
      });
      setSubmittedApp(created);
      setCoverLetter("");
      setResumeUrl("");
    } catch (error) {
      if (error instanceof ApiClientError && error.statusCode === 401) {
        await refreshCurrentUser();
        return;
      }
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to submit your application right now.";
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section className={styles.section} aria-labelledby="apply-heading">
      <h2 id="apply-heading" className={styles.heading}>
        Apply for {jobTitle}
      </h2>

      {submittedApp !== null && (
        <div className={styles.bannerSuccess} role="status" aria-live="polite">
          <p>
            Application submitted! Current status: <strong>{submittedApp.status}</strong>.
          </p>
          <p>
            <Link to="/applications">View my applications</Link>
          </p>
        </div>
      )}

      {formError && (
        <div className={styles.bannerError} role="alert">
          {formError}
        </div>
      )}

      <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="application-cover-letter">
            Cover letter
          </label>
          <textarea
            id="application-cover-letter"
            name="cover_letter"
            required
            className={styles.textarea}
            placeholder="Describe your relevant experience and interest in this role..."
            value={coverLetter}
            onChange={(event) => setCoverLetter(event.target.value)}
            aria-invalid={coverLetterError !== null}
            aria-describedby={
              coverLetterError
                ? "application-cover-letter-hint application-cover-letter-error"
                : "application-cover-letter-hint"
            }
            disabled={isSubmitting}
          />
          <div className={styles.hintRow}>
            <span id="application-cover-letter-hint">20–1,000 characters</span>
            <span>{coverLetter.trim().length} / 1,000 characters</span>
          </div>
          {coverLetterError && (
            <p id="application-cover-letter-error" className={styles.fieldError}>
              {coverLetterError}
            </p>
          )}
        </div>

        <div className={styles.field}>
          <label className={styles.label} htmlFor="application-resume-url">
            Résumé URL (optional)
          </label>
          <input
            id="application-resume-url"
            name="resume_url"
            type="url"
            className={styles.input}
            placeholder="https://example.com/resume.pdf"
            value={resumeUrl}
            onChange={(event) => setResumeUrl(event.target.value)}
            aria-invalid={resumeUrlError !== null}
            aria-describedby={
              resumeUrlError ? "application-resume-hint application-resume-error" : "application-resume-hint"
            }
            disabled={isSubmitting}
          />
          <span id="application-resume-hint" className={styles.hintRow}>
            Optional absolute HTTP or HTTPS URL.
          </span>
          {resumeUrlError && (
            <p id="application-resume-error" className={styles.fieldError}>
              {resumeUrlError}
            </p>
          )}
        </div>

        <div className={styles.actions}>
          <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
            {isSubmitting ? "Submitting application..." : "Submit application"}
          </button>
        </div>
      </form>
    </section>
  );
}
