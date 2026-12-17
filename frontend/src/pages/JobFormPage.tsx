import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { createJob, fetchJobDetails, updateJob } from '../api/jobs';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Spinner';
import { useAuth } from '../context/AuthContext';
import { usePageTitle } from '../hooks/usePageTitle';
import {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  WORK_MODES,
  type EmploymentType,
  type JobStatus,
  type WorkMode,
} from '../types/jobs';

interface JobFieldErrors {
  title?: string;
  company_name?: string;
  location?: string;
  description?: string;
}

export function JobFormPage() {
  const { id } = useParams<{ id?: string }>();
  const isEditMode = Boolean(id);
  usePageTitle(isEditMode ? 'Edit Job Posting' : 'Create Job Posting');

  const { token, user } = useAuth();
  const navigate = useNavigate();

  const [title, setTitle] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [location, setLocation] = useState('');
  const [workMode, setWorkMode] = useState<WorkMode>('Remote');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('Full-time');
  const [status, setStatus] = useState<JobStatus>('Published');
  const [description, setDescription] = useState('');

  const [isLoadingJob, setIsLoadingJob] = useState<boolean>(isEditMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<JobFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const titleRef = useRef<HTMLInputElement>(null);
  const companyRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!isEditMode || !id) {
      setIsLoadingJob(false);
      return;
    }

    const controller = new AbortController();
    async function loadExisting() {
      setIsLoadingJob(true);
      setLoadError(null);
      try {
        const job = await fetchJobDetails(id as string, token, controller.signal);
        if (user && job.employer_id !== user.id) {
          setLoadError('You do not have permission to edit another employer’s job posting.');
          return;
        }
        setTitle(job.title);
        setCompanyName(job.company_name);
        setLocation(job.location);
        setWorkMode(job.work_mode);
        setEmploymentType(job.employment_type);
        setStatus(job.status);
        setDescription(job.description);
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        setLoadError(
          error instanceof ApiError
            ? error.message
            : 'Unable to load the job posting for editing.',
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingJob(false);
        }
      }
    }

    void loadExisting();
    return () => controller.abort();
  }, [id, isEditMode, token, user]);

  function validate(): boolean {
    const errors: JobFieldErrors = {};
    const trimmedTitle = title.trim();
    const trimmedCompany = companyName.trim();
    const trimmedLocation = location.trim();
    const trimmedDescription = description.trim();

    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      errors.title = 'Title must be between 3 and 120 characters.';
    }
    if (trimmedCompany.length < 2 || trimmedCompany.length > 100) {
      errors.company_name = 'Company name must be between 2 and 100 characters.';
    }
    if (trimmedLocation.length < 2 || trimmedLocation.length > 100) {
      errors.location = 'Location must be between 2 and 100 characters.';
    }
    if (trimmedDescription.length < 30 || trimmedDescription.length > 5000) {
      errors.description = 'Description must be between 30 and 5,000 characters.';
    }

    setFieldErrors(errors);
    if (errors.title) {
      titleRef.current?.focus();
      return false;
    }
    if (errors.company_name) {
      companyRef.current?.focus();
      return false;
    }
    if (errors.location) {
      locationRef.current?.focus();
      return false;
    }
    if (errors.description) {
      descriptionRef.current?.focus();
      return false;
    }
    return true;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);
    if (!validate() || !token) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditMode && id) {
        const updated = await updateJob(token, id, {
          title: title.trim(),
          company_name: companyName.trim(),
          location: location.trim(),
          work_mode: workMode,
          employment_type: employmentType,
          status,
          description: description.trim(),
        });
        navigate('/employer/jobs', {
          replace: true,
          state: { statusMessage: `Updated "${updated.title}".` },
        });
      } else {
        const created = await createJob(token, {
          title: title.trim(),
          company_name: companyName.trim(),
          location: location.trim(),
          work_mode: workMode,
          employment_type: employmentType,
          description: description.trim(),
        });
        navigate('/employer/jobs', {
          replace: true,
          state: { statusMessage: `Published "${created.title}".` },
        });
      }
    } catch (error) {
      setSubmitError(
        error instanceof ApiError
          ? error.message
          : 'Unable to save the job posting right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isLoadingJob) {
    return (
      <Card>
        <Spinner label="Loading job posting…" />
      </Card>
    );
  }

  if (loadError) {
    return (
      <div className="page-stack">
        <nav aria-label="Breadcrumb">
          <Link to="/employer/jobs" className="back-link">
            ← Back to Manage Job Postings
          </Link>
        </nav>
        <Card>
          <div className="form-stack">
            <h1 className="section-title">Unable to Edit Job Posting</h1>
            <Alert variant="error" title="Cannot edit job posting">
              {loadError}
            </Alert>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="page-stack">
      <nav aria-label="Breadcrumb">
        <Link to="/employer/jobs" className="back-link">
          ← Back to Manage Job Postings
        </Link>
      </nav>

      <div className="form-container">
        <Card>
          <div className="auth-header">
            <h1 className="auth-title">
              {isEditMode ? 'Edit Job Posting' : 'Create Job Posting'}
            </h1>
            <p className="auth-subtitle">
              {isEditMode
                ? 'Update the details or status of your job opportunity.'
                : 'New job postings are published immediately and visible in public search.'}
            </p>
          </div>

          <div className="form-stack">
            {submitError ? (
              <Alert variant="error" title="Could not save job posting">
                {submitError}
              </Alert>
            ) : null}

            <form onSubmit={handleSubmit} noValidate className="form-stack">
              <div className="form-field">
                <label htmlFor="job-title" className="form-label">
                  Job title
                </label>
                <input
                  ref={titleRef}
                  id="job-title"
                  name="title"
                  type="text"
                  className="form-input"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={
                    fieldErrors.title ? 'job-title-hint job-title-error' : 'job-title-hint'
                  }
                  required
                />
                <p id="job-title-hint" className="form-hint">
                  3–120 characters.
                </p>
                {fieldErrors.title ? (
                  <p id="job-title-error" className="form-error" role="alert">
                    {fieldErrors.title}
                  </p>
                ) : null}
              </div>

              <div className="form-row-two">
                <div className="form-field">
                  <label htmlFor="job-company" className="form-label">
                    Company name
                  </label>
                  <input
                    ref={companyRef}
                    id="job-company"
                    name="company_name"
                    type="text"
                    className="form-input"
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    aria-invalid={Boolean(fieldErrors.company_name)}
                    aria-describedby={
                      fieldErrors.company_name
                        ? 'job-company-hint job-company-error'
                        : 'job-company-hint'
                    }
                    required
                  />
                  <p id="job-company-hint" className="form-hint">
                    2–100 characters.
                  </p>
                  {fieldErrors.company_name ? (
                    <p id="job-company-error" className="form-error" role="alert">
                      {fieldErrors.company_name}
                    </p>
                  ) : null}
                </div>

                <div className="form-field">
                  <label htmlFor="job-location" className="form-label">
                    Location
                  </label>
                  <input
                    ref={locationRef}
                    id="job-location"
                    name="location"
                    type="text"
                    className="form-input"
                    value={location}
                    onChange={(event) => setLocation(event.target.value)}
                    aria-invalid={Boolean(fieldErrors.location)}
                    aria-describedby={
                      fieldErrors.location
                        ? 'job-location-hint job-location-error'
                        : 'job-location-hint'
                    }
                    required
                  />
                  <p id="job-location-hint" className="form-hint">
                    2–100 characters (e.g. Milan, Italy or Remote).
                  </p>
                  {fieldErrors.location ? (
                    <p id="job-location-error" className="form-error" role="alert">
                      {fieldErrors.location}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="form-row-two">
                <div className="form-field">
                  <label htmlFor="job-work-mode" className="form-label">
                    Work mode
                  </label>
                  <select
                    id="job-work-mode"
                    name="work_mode"
                    className="form-input"
                    value={workMode}
                    onChange={(event) => setWorkMode(event.target.value as WorkMode)}
                  >
                    {WORK_MODES.map((mode) => (
                      <option key={mode} value={mode}>
                        {mode}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="job-employment-type" className="form-label">
                    Employment type
                  </label>
                  <select
                    id="job-employment-type"
                    name="employment_type"
                    className="form-input"
                    value={employmentType}
                    onChange={(event) =>
                      setEmploymentType(event.target.value as EmploymentType)
                    }
                  >
                    {EMPLOYMENT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isEditMode ? (
                <div className="form-field">
                  <label htmlFor="job-status" className="form-label">
                    Status
                  </label>
                  <select
                    id="job-status"
                    name="status"
                    className="form-input"
                    value={status}
                    onChange={(event) => setStatus(event.target.value as JobStatus)}
                  >
                    {JOB_STATUSES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                  <p className="form-hint">
                    Closing a job removes it from public search results while preserving existing
                    applications.
                  </p>
                </div>
              ) : null}

              <div className="form-field">
                <label htmlFor="job-description" className="form-label">
                  Description
                </label>
                <textarea
                  ref={descriptionRef}
                  id="job-description"
                  name="description"
                  rows={7}
                  className="form-input form-textarea"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.description)}
                  aria-describedby={
                    fieldErrors.description
                      ? 'job-description-hint job-description-error'
                      : 'job-description-hint'
                  }
                  required
                />
                <p id="job-description-hint" className="form-hint">
                  30–5,000 characters ({description.trim().length} / 5,000).
                </p>
                {fieldErrors.description ? (
                  <p id="job-description-error" className="form-error" role="alert">
                    {fieldErrors.description}
                  </p>
                ) : null}
              </div>

              <div className="filter-actions">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting
                    ? isEditMode
                      ? 'Saving changes…'
                      : 'Publishing job…'
                    : isEditMode
                      ? 'Save changes'
                      : 'Publish job'}
                </Button>
                <Link to="/employer/jobs" className="btn btn--secondary">
                  Cancel
                </Link>
              </div>
            </form>
          </div>
        </Card>
      </div>
    </div>
  );
}
