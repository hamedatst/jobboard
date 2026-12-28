import { useRef, useState } from "react";
import type { FormEvent } from "react";

import { submitApplication } from "../../api/applications";
import { ApiError } from "../../api/client";
import type { Application } from "../../types/applications";
import { isValidHttpUrl } from "../../utils/format";
import { Alert } from "../ui/Alert";
import { Button, LinkButton } from "../ui/Button";
import { FormField } from "../ui/FormField";
import styles from "./ApplicationForm.module.css";

interface ApplicationFormProps {
  jobId: number;
  jobTitle: string;
  token: string;
}

interface FieldErrors {
  coverLetter?: string;
  resumeUrl?: string;
}

export function ApplicationForm({ jobId, jobTitle, token }: ApplicationFormProps) {
  const [coverLetter, setCoverLetter] = useState("");
  const [resumeUrl, setResumeUrl] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedApp, setSubmittedApp] = useState<Application | null>(null);

  const coverLetterRef = useRef<HTMLTextAreaElement>(null);
  const resumeUrlRef = useRef<HTMLInputElement>(null);

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedLetter = coverLetter.trim();
    const trimmedUrl = resumeUrl.trim();

    if (trimmedLetter.length < 20 || trimmedLetter.length > 1000) {
      errors.coverLetter = "Cover letter must be between 20 and 1,000 characters.";
    }
    if (trimmedUrl.length > 0 && !isValidHttpUrl(trimmedUrl)) {
      errors.resumeUrl = "Enter a valid absolute URL starting with http:// or https://.";
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.coverLetter) {
        coverLetterRef.current?.focus();
      } else if (errors.resumeUrl) {
        resumeUrlRef.current?.focus();
      }
      return;
    }

    const trimmedUrl = resumeUrl.trim();
    setIsSubmitting(true);
    try {
      const created = await submitApplication(token, jobId, {
        cover_letter: coverLetter.trim(),
        resume_url: trimmedUrl.length > 0 ? trimmedUrl : null,
      });
      setSubmittedApp(created);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : "Unable to submit your application right now. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (submittedApp) {
    return (
      <div className={styles.successBlock}>
        <Alert
          tone="success"
          title="Application submitted"
          message={`Your application for "${jobTitle}" has been recorded with status ${submittedApp.status}.`}
          role="status"
        />
        <div>
          <LinkButton to="/me/applications">View my applications</LinkButton>
        </div>
      </div>
    );
  }

  const trimmedLength = coverLetter.trim().length;

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      {submitError && (
        <Alert tone="danger" title="Application not submitted" message={submitError} role="alert" />
      )}

      <div className={styles.field}>
        <label htmlFor="apply-cover-letter" className={styles.label}>
          Cover letter
        </label>
        <textarea
          ref={coverLetterRef}
          id="apply-cover-letter"
          name="cover_letter"
          className={`${styles.textarea} ${fieldErrors.coverLetter ? styles.inputError : ""}`}
          required
          minLength={20}
          maxLength={1000}
          placeholder="Explain why you are a strong fit for this role..."
          value={coverLetter}
          onChange={(event) => setCoverLetter(event.target.value)}
          aria-invalid={fieldErrors.coverLetter ? "true" : undefined}
          aria-describedby={
            fieldErrors.coverLetter
              ? "apply-cover-letter-error apply-cover-letter-hint"
              : "apply-cover-letter-hint"
          }
          disabled={isSubmitting}
        />
        <div className={styles.hintRow}>
          <p id="apply-cover-letter-hint" className={styles.hint}>
            Required. 20 to 1,000 characters.
          </p>
          <p className={styles.hint} aria-live="polite">
            {trimmedLength} / 1,000
          </p>
        </div>
        {fieldErrors.coverLetter && (
          <p id="apply-cover-letter-error" className={styles.error} role="alert">
            {fieldErrors.coverLetter}
          </p>
        )}
      </div>

      <FormField
        ref={resumeUrlRef}
        id="apply-resume-url"
        name="resume_url"
        type="url"
        label="Résumé URL (optional)"
        placeholder="https://example.com/your-resume.pdf"
        hint="Optional. Provide an absolute HTTP or HTTPS link to your résumé."
        value={resumeUrl}
        onChange={(event) => setResumeUrl(event.target.value)}
        error={fieldErrors.resumeUrl}
        disabled={isSubmitting}
      />

      <div className={styles.actions}>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Submitting application..." : "Submit application"}
        </Button>
      </div>
    </form>
  );
}
