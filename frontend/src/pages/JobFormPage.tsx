import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ApiClientError } from "../api/client";
import { createJob, fetchJobDetails, updateJob } from "../api/jobs";
import { useAuth } from "../hooks/useAuth";
import {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  WORK_MODES,
  type EmploymentType,
  type JobStatus,
  type WorkMode,
} from "../types/job";
import styles from "./JobFormPage.module.css";

interface FieldErrors {
  title?: string;
  companyName?: string;
  location?: string;
  description?: string;
}

export function JobFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);
  const parsedId = id && /^\d+$/.test(id) ? Number.parseInt(id, 10) : null;

  const { accessToken, user, refreshCurrentUser } = useAuth();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [location, setLocation] = useState("");
  const [workMode, setWorkMode] = useState<WorkMode>("Remote");
  const [employmentType, setEmploymentType] = useState<EmploymentType>("Full-time");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<JobStatus>("Published");

  const [isLoadingInitial, setIsLoadingInitial] = useState(isEditMode);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ownershipDenied, setOwnershipDenied] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!isEditMode) {
      setTitle("");
      setCompanyName("");
      setLocation("");
      setWorkMode("Remote");
      setEmploymentType("Full-time");
      setDescription("");
      setStatus("Published");
      setFieldErrors({});
      setFormError(null);
      setIsLoadingInitial(false);
      setLoadError(null);
      setOwnershipDenied(false);
      return;
    }

    if (parsedId === null) {
      setIsLoadingInitial(false);
      setLoadError("Job posting not found.");
      return;
    }

    const controller = new AbortController();
    setIsLoadingInitial(true);
    setLoadError(null);
    setOwnershipDenied(false);

    fetchJobDetails(parsedId, controller.signal, accessToken)
      .then((job) => {
        if (controller.signal.aborted) {
          return;
        }
        if (user !== null && job.employer_id !== user.id) {
          setOwnershipDenied(true);
          setIsLoadingInitial(false);
          return;
        }
        setTitle(job.title);
        setCompanyName(job.company_name);
        setLocation(job.location);
        setWorkMode(job.work_mode);
        setEmploymentType(job.employment_type);
        setDescription(job.description);
        setStatus(job.status);
        setIsLoadingInitial(false);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message =
          error instanceof ApiClientError
            ? error.message
            : "Unable to load job posting for editing.";
        setLoadError(message);
        setIsLoadingInitial(false);
      });

    return () => {
      controller.abort();
    };
  }, [isEditMode, parsedId, user, accessToken]);

  const validate = (): boolean => {
    const errors: FieldErrors = {};
    const trimmedTitle = title.trim();
    const trimmedCompany = companyName.trim();
    const trimmedLocation = location.trim();
    const trimmedDescription = description.trim();

    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      errors.title = "Title must be between 3 and 120 characters.";
    }
    if (trimmedCompany.length < 2 || trimmedCompany.length > 100) {
      errors.companyName = "Company name must be between 2 and 100 characters.";
    }
    if (trimmedLocation.length < 2 || trimmedLocation.length > 100) {
      errors.location = "Location must be between 2 and 100 characters.";
    }
    if (trimmedDescription.length < 30 || trimmedDescription.length > 5000) {
      errors.description = "Description must be between 30 and 5,000 characters.";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    if (!validate() || !accessToken) {
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditMode && parsedId !== null) {
        await updateJob(accessToken, parsedId, {
          title: title.trim(),
          company_name: companyName.trim(),
          location: location.trim(),
          work_mode: workMode,
          employment_type: employmentType,
          description: description.trim(),
          status,
        });
        navigate("/employer/jobs", {
          replace: true,
          state: { notice: `Updated job posting "${title.trim()}".` },
        });
      } else {
        const created = await createJob(accessToken, {
          title: title.trim(),
          company_name: companyName.trim(),
          location: location.trim(),
          work_mode: workMode,
          employment_type: employmentType,
          description: description.trim(),
        });
        navigate("/employer/jobs", {
          replace: true,
          state: { notice: `Published job posting "${created.title}".` },
        });
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.statusCode === 401) {
        await refreshCurrentUser();
        return;
      }
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to save job posting right now.";
      setFormError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingInitial) {
    return (
      <div className={styles.wrapper}>
        <section className={styles.card} role="status" aria-live="polite" aria-busy="true">
          <p>Loading job posting...</p>
        </section>
      </div>
    );
  }

  if (ownershipDenied) {
    return (
      <div className={styles.wrapper}>
        <section className={styles.card} role="alert">
          <h1 className={styles.title}>Insufficient permissions</h1>
          <p className={styles.subtitle}>
            You do not have permission to edit a job posting owned by another employer.
          </p>
          <div className={styles.actions}>
            <Link className={styles.cancelLink} to="/employer/jobs">
              Back to my jobs
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className={styles.wrapper}>
        <section className={styles.card} role="alert">
          <h1 className={styles.title}>Unable to load job posting</h1>
          <p className={styles.bannerError}>{loadError}</p>
          <div className={styles.actions}>
            <Link className={styles.cancelLink} to="/employer/jobs">
              Back to my jobs
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className={styles.wrapper}>
      <Link className={styles.backLink} to="/employer/jobs">
        ← Back to my jobs
      </Link>

      <section className={styles.card} aria-labelledby="job-form-heading">
        <header className={styles.header}>
          <h1 id="job-form-heading" className={styles.title}>
            {isEditMode ? "Edit Job Posting" : "Post a New Job"}
          </h1>
          <p className={styles.subtitle}>
            {isEditMode
              ? "Update job details or change publication status."
              : "New job postings are published immediately to public search results."}
          </p>
        </header>

        {formError && (
          <div className={styles.bannerError} role="alert">
            {formError}
          </div>
        )}

        <form className={styles.form} onSubmit={handleSubmit} noValidate aria-busy={isSubmitting}>
          <div className={styles.field}>
            <label className={styles.label} htmlFor="job-title">
              Job title
            </label>
            <input
              id="job-title"
              name="title"
              type="text"
              required
              className={styles.input}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-invalid={fieldErrors.title !== undefined}
              aria-describedby={fieldErrors.title ? "job-title-error" : "job-title-hint"}
              disabled={isSubmitting}
            />
            <div className={styles.hintRow}>
              <span id="job-title-hint">3–120 characters</span>
            </div>
            {fieldErrors.title && (
              <p id="job-title-error" className={styles.fieldError}>
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div className={styles.rowTwo}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="job-company">
                Company name
              </label>
              <input
                id="job-company"
                name="company_name"
                type="text"
                required
                className={styles.input}
                value={companyName}
                onChange={(event) => setCompanyName(event.target.value)}
                aria-invalid={fieldErrors.companyName !== undefined}
                aria-describedby={fieldErrors.companyName ? "job-company-error" : undefined}
                disabled={isSubmitting}
              />
              {fieldErrors.companyName && (
                <p id="job-company-error" className={styles.fieldError}>
                  {fieldErrors.companyName}
                </p>
              )}
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="job-location">
                Location
              </label>
              <input
                id="job-location"
                name="location"
                type="text"
                required
                className={styles.input}
                value={location}
                onChange={(event) => setLocation(event.target.value)}
                aria-invalid={fieldErrors.location !== undefined}
                aria-describedby={fieldErrors.location ? "job-location-error" : undefined}
                disabled={isSubmitting}
              />
              {fieldErrors.location && (
                <p id="job-location-error" className={styles.fieldError}>
                  {fieldErrors.location}
                </p>
              )}
            </div>
          </div>

          <div className={styles.rowTwo}>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="job-work-mode">
                Work mode
              </label>
              <select
                id="job-work-mode"
                name="work_mode"
                className={styles.select}
                value={workMode}
                onChange={(event) => setWorkMode(event.target.value as WorkMode)}
                disabled={isSubmitting}
              >
                {WORK_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {mode}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.field}>
              <label className={styles.label} htmlFor="job-employment-type">
                Employment type
              </label>
              <select
                id="job-employment-type"
                name="employment_type"
                className={styles.select}
                value={employmentType}
                onChange={(event) => setEmploymentType(event.target.value as EmploymentType)}
                disabled={isSubmitting}
              >
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {isEditMode && (
            <div className={styles.field}>
              <label className={styles.label} htmlFor="job-status">
                Status
              </label>
              <select
                id="job-status"
                name="status"
                className={styles.select}
                value={status}
                onChange={(event) => setStatus(event.target.value as JobStatus)}
                disabled={isSubmitting}
              >
                {JOB_STATUSES.map((itemStatus) => (
                  <option key={itemStatus} value={itemStatus}>
                    {itemStatus}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.field}>
            <label className={styles.label} htmlFor="job-description">
              Description
            </label>
            <textarea
              id="job-description"
              name="description"
              required
              className={styles.textarea}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              aria-invalid={fieldErrors.description !== undefined}
              aria-describedby={
                fieldErrors.description ? "job-description-hint job-description-error" : "job-description-hint"
              }
              disabled={isSubmitting}
            />
            <div className={styles.hintRow}>
              <span id="job-description-hint">30–5,000 characters</span>
              <span>{description.trim().length} / 5,000 characters</span>
            </div>
            {fieldErrors.description && (
              <p id="job-description-error" className={styles.fieldError}>
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className={styles.actions}>
            <button type="submit" className={styles.submitButton} disabled={isSubmitting}>
              {isSubmitting
                ? isEditMode
                  ? "Saving changes..."
                  : "Publishing job..."
                : isEditMode
                  ? "Save changes"
                  : "Publish job"}
            </button>
            <Link className={styles.cancelLink} to="/employer/jobs">
              Cancel
            </Link>
          </div>
        </form>
      </section>
    </div>
  );
}
