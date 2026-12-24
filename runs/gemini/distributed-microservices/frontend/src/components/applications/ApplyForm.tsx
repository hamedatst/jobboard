import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { submitApplication } from '../../api/applications';
import { ApiError } from '../../api/client';
import { isValidHttpUrl } from '../../utils/validation';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface ApplyFormProps {
  jobId: string;
  jobTitle: string;
  token: string;
}

export function ApplyForm({ jobId, jobTitle, token }: ApplyFormProps) {
  const [coverLetter, setCoverLetter] = useState('');
  const [resumeUrl, setResumeUrl] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ cover_letter?: string; resume_url?: string }>(
    {},
  );
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const coverLetterRef = useRef<HTMLTextAreaElement>(null);
  const resumeUrlRef = useRef<HTMLInputElement>(null);

  function validate(): boolean {
    const errors: { cover_letter?: string; resume_url?: string } = {};
    const trimmedLetter = coverLetter.trim();
    const trimmedUrl = resumeUrl.trim();

    if (trimmedLetter.length < 20 || trimmedLetter.length > 1000) {
      errors.cover_letter = 'Cover letter must be between 20 and 1,000 characters.';
    }
    if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
      errors.resume_url = 'Enter a valid absolute http:// or https:// URL, or leave blank.';
    }
    setFieldErrors(errors);
    if (errors.cover_letter) {
      coverLetterRef.current?.focus();
      return false;
    }
    if (errors.resume_url) {
      resumeUrlRef.current?.focus();
      return false;
    }
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    if (!validate()) {
      return;
    }

    setIsSubmitting(true);
    try {
      await submitApplication(token, jobId, {
        cover_letter: coverLetter.trim(),
        resume_url: resumeUrl.trim() ? resumeUrl.trim() : null,
      });
      setSubmitted(true);
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : 'Unable to submit your application right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <Card>
        <div className="form-stack">
          <Alert variant="success" title="Application submitted">
            Your application for <strong>{jobTitle}</strong> has been submitted with status{' '}
            <strong>Submitted</strong>.
          </Alert>
          <div>
            <Link to="/applications" className="btn btn--primary">
              View my applications
            </Link>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <div className="auth-header">
        <h2 className="section-title">Apply for this Job</h2>
        <p className="auth-subtitle">
          Submit your cover letter and an optional link to your online résumé.
        </p>
      </div>

      <div className="form-stack">
        {submitError ? (
          <Alert variant="error" title="Application could not be submitted">
            {submitError}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="form-stack">
          <div className="form-field">
            <label htmlFor="apply-cover-letter" className="form-label">
              Cover letter
            </label>
            <textarea
              ref={coverLetterRef}
              id="apply-cover-letter"
              name="cover_letter"
              rows={5}
              className="form-input form-textarea"
              value={coverLetter}
              onChange={(event) => setCoverLetter(event.target.value)}
              aria-invalid={Boolean(fieldErrors.cover_letter)}
              aria-describedby={
                fieldErrors.cover_letter
                  ? 'apply-cover-letter-hint apply-cover-letter-error'
                  : 'apply-cover-letter-hint'
              }
              required
            />
            <p id="apply-cover-letter-hint" className="form-hint">
              20–1,000 characters ({coverLetter.trim().length} / 1,000).
            </p>
            {fieldErrors.cover_letter ? (
              <p id="apply-cover-letter-error" className="form-error" role="alert">
                {fieldErrors.cover_letter}
              </p>
            ) : null}
          </div>

          <div className="form-field">
            <label htmlFor="apply-resume-url" className="form-label">
              Résumé URL (optional)
            </label>
            <input
              ref={resumeUrlRef}
              id="apply-resume-url"
              name="resume_url"
              type="url"
              className="form-input"
              placeholder="https://example.com/your-resume.pdf"
              value={resumeUrl}
              onChange={(event) => setResumeUrl(event.target.value)}
              aria-invalid={Boolean(fieldErrors.resume_url)}
              aria-describedby={
                fieldErrors.resume_url
                  ? 'apply-resume-url-hint apply-resume-url-error'
                  : 'apply-resume-url-hint'
              }
            />
            <p id="apply-resume-url-hint" className="form-hint">
              Optional absolute HTTP or HTTPS link. File uploads are not used.
            </p>
            {fieldErrors.resume_url ? (
              <p id="apply-resume-url-error" className="form-error" role="alert">
                {fieldErrors.resume_url}
              </p>
            ) : null}
          </div>

          <div>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting application…' : 'Submit application'}
            </Button>
          </div>
        </form>
      </div>
    </Card>
  );
}
