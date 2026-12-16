import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { submitApplication } from "../api/applications";
import { ApiClientError } from "../api/client";
import { useAuth } from "../hooks/useAuth";
import ui from "../styles/ui.module.css";
import type { Application } from "../types/application";
import {
  APPLICATION_FIELD_LIMITS,
  focusFirstField,
  validateApplicationFields,
} from "../utils/validation";
import styles from "./ApplicationForm.module.css";
import { StatusBanner } from "./StatusBanner";

interface ApplicationFormProps {
  jobId: number;
  jobTitle: string;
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
    const errors = validateApplicationFields({ coverLetter, resumeUrl });
    setCoverLetterError(errors.coverLetter ?? null);
    setResumeUrlError(errors.resumeUrl ?? null);

    const invalidIds: string[] = [];
    if (errors.coverLetter) {
      invalidIds.push("application-cover-letter");
    }
    if (errors.resumeUrl) {
      invalidIds.push("application-resume-url");
    }
    if (invalidIds.length > 0) {
      focusFirstField(invalidIds);
      return false;
    }
    return true;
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

  const trimmedLength = coverLetter.trim().length;
  const coverLetterTooLong = trimmedLength > APPLICATION_FIELD_LIMITS.coverLetterMax;

  return (
    <section className={styles.section} aria-labelledby="apply-heading">
      <h2 id="apply-heading" className={styles.heading}>
        Apply for {jobTitle}
      </h2>

      {submittedApp !== null && (
        <StatusBanner tone="success" role="status">
          <p>
            Application submitted! Current status: <strong>{submittedApp.status}</strong>.
          </p>
          <p>
            <Link to="/applications">View my applications</Link>
          </p>
        </StatusBanner>
      )}

      {formError && <StatusBanner tone="error">{formError}</StatusBanner>}

      <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
        <div className={ui.field}>
          <label className={ui.label} htmlFor="application-cover-letter">
            Cover letter
          </label>
          <textarea
            id="application-cover-letter"
            name="cover_letter"
            required
            className={ui.textarea}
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
          <div className={ui.hintRow}>
            <span id="application-cover-letter-hint">20–1,000 characters</span>
            <span className={coverLetterTooLong ? ui.hintError : undefined}>
              {trimmedLength} / 1,000 characters
            </span>
          </div>
          {coverLetterError && (
            <p id="application-cover-letter-error" className={ui.fieldError}>
              {coverLetterError}
            </p>
          )}
        </div>

        <div className={ui.field}>
          <label className={ui.label} htmlFor="application-resume-url">
            Résumé URL (optional)
          </label>
          <input
            id="application-resume-url"
            name="resume_url"
            type="url"
            className={ui.input}
            placeholder="https://example.com/resume.pdf"
            value={resumeUrl}
            onChange={(event) => setResumeUrl(event.target.value)}
            aria-invalid={resumeUrlError !== null}
            aria-describedby={
              resumeUrlError ? "application-resume-hint application-resume-error" : "application-resume-hint"
            }
            disabled={isSubmitting}
          />
          <span id="application-resume-hint" className={ui.hintRow}>
            Optional absolute HTTP or HTTPS URL.
          </span>
          {resumeUrlError && (
            <p id="application-resume-error" className={ui.fieldError}>
              {resumeUrlError}
            </p>
          )}
        </div>

        <div className={ui.actionsRow}>
          <button type="submit" className={ui.primaryButton} disabled={isSubmitting}>
            {isSubmitting ? "Submitting application..." : "Submit application"}
          </button>
        </div>
      </form>
    </section>
  );
}
