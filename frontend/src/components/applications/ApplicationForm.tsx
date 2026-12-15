import { useState, type FormEvent } from "react";
import { submitApplication } from "../../api/applications";
import { ApiError, extractApiErrorMessage } from "../../api/client";
import { focusFirstInvalidField } from "../../utils/focus";
import { validateOptionalHttpUrl, validateTextLength } from "../../utils/validation";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { ButtonLink } from "../ui/ButtonLink";
import { Card } from "../ui/Card";
import { FormField } from "../ui/FormField";
import { TextAreaField } from "../ui/TextAreaField";
import styles from "./ApplicationForm.module.css";

export interface ApplicationFormProps {
  jobId: number;
  jobTitle: string;
  token: string;
}

export function ApplicationForm({ jobId, jobTitle, token }: ApplicationFormProps) {
  const [coverLetter, setCoverLetter] = useState("");
  const [resumeUrl, setResumeUrl] = useState("");
  const [coverLetterError, setCoverLetterError] = useState<string | null>(null);
  const [resumeUrlError, setResumeUrlError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const nextCoverError = validateTextLength(coverLetter, {
      label: "Cover letter",
      min: 20,
      max: 1000,
    });
    const nextUrlError = validateOptionalHttpUrl(resumeUrl);
    setCoverLetterError(nextCoverError);
    setResumeUrlError(nextUrlError);

    if (
      focusFirstInvalidField([
        { id: "application-cover-letter", error: nextCoverError },
        { id: "application-resume-url", error: nextUrlError },
      ])
    ) {
      return;
    }

    setIsSubmitting(true);
    try {
      const trimmedUrl = resumeUrl.trim();
      await submitApplication(token, jobId, {
        cover_letter: coverLetter.trim(),
        resume_url: trimmedUrl ? trimmedUrl : null,
      });
      setIsSubmitted(true);
      setCoverLetter("");
      setResumeUrl("");
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 409) {
        setSubmitError(
          extractApiErrorMessage(
            error,
            "You have already applied to this job or the posting is closed."
          )
        );
      } else if (error instanceof ApiError && error.status === 422) {
        setSubmitError(
          extractApiErrorMessage(error, "Please check your application details and try again.")
        );
      } else {
        setSubmitError(
          extractApiErrorMessage(error, "Unable to submit your application right now.")
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card aria-labelledby="apply-heading" aria-busy={isSubmitting}>
      <h2 id="apply-heading" className={styles.heading}>
        Apply for {jobTitle}
      </h2>
      <p className={styles.subtitle}>
        Submit a cover letter and an optional HTTP/HTTPS link to your résumé.
      </p>

      {isSubmitted ? (
        <Alert variant="success" title="Application submitted">
          <p>Your application has been recorded with status Submitted.</p>
          <div className={styles.successActions}>
            <ButtonLink to="/applications">View my applications</ButtonLink>
          </div>
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} className={styles.form} noValidate>
          {submitError && (
            <Alert variant="error" title="Application could not be submitted">
              {submitError}
            </Alert>
          )}

          <TextAreaField
            id="application-cover-letter"
            name="cover_letter"
            label="Cover letter"
            placeholder="Explain why you are a strong fit for this role…"
            hint="20 to 1,000 characters"
            characterCount={coverLetter.trim().length}
            maxCharacters={1000}
            className={styles.textarea}
            value={coverLetter}
            onChange={(event) => {
              setCoverLetter(event.target.value);
              if (coverLetterError) setCoverLetterError(null);
            }}
            error={coverLetterError}
            disabled={isSubmitting}
            required
          />

          <FormField
            id="application-resume-url"
            name="resume_url"
            label="Résumé URL (optional)"
            type="url"
            placeholder="https://example.com/my-resume.pdf"
            hint="Must start with http:// or https://. File uploads are not required."
            value={resumeUrl}
            onChange={(event) => {
              setResumeUrl(event.target.value);
              if (resumeUrlError) setResumeUrlError(null);
            }}
            error={resumeUrlError}
            disabled={isSubmitting}
          />

          <div className={styles.actions}>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Submitting application…" : "Submit application"}
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
