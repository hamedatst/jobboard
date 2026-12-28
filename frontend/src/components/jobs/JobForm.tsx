import { useRef, useState } from "react";
import type { FormEvent } from "react";

import {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  WORK_MODES,
  type EmploymentType,
  type JobStatus,
  type WorkMode,
} from "../../types/jobs";
import { Alert } from "../ui/Alert";
import { Button, LinkButton } from "../ui/Button";
import { FormField } from "../ui/FormField";
import styles from "./JobForm.module.css";

export interface JobFormValues {
  title: string;
  company_name: string;
  description: string;
  location: string;
  work_mode: WorkMode;
  employment_type: EmploymentType;
  status: JobStatus;
}

interface JobFormProps {
  mode: "create" | "edit";
  initialValues?: Partial<JobFormValues>;
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: (values: JobFormValues) => Promise<void>;
  cancelTo: string;
}

interface FieldErrors {
  title?: string;
  company_name?: string;
  description?: string;
  location?: string;
}

export function JobForm({
  mode,
  initialValues,
  isSubmitting,
  submitError,
  onSubmit,
  cancelTo,
}: JobFormProps) {
  const [title, setTitle] = useState(initialValues?.title ?? "");
  const [companyName, setCompanyName] = useState(initialValues?.company_name ?? "");
  const [location, setLocation] = useState(initialValues?.location ?? "");
  const [workMode, setWorkMode] = useState<WorkMode>(initialValues?.work_mode ?? "Remote");
  const [employmentType, setEmploymentType] = useState<EmploymentType>(
    initialValues?.employment_type ?? "Full-time",
  );
  const [description, setDescription] = useState(initialValues?.description ?? "");
  const [status, setStatus] = useState<JobStatus>(initialValues?.status ?? "Published");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const titleRef = useRef<HTMLInputElement>(null);
  const companyRef = useRef<HTMLInputElement>(null);
  const locationRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedTitle = title.trim();
    const trimmedCompany = companyName.trim();
    const trimmedLocation = location.trim();
    const trimmedDescription = description.trim();

    if (trimmedTitle.length < 3 || trimmedTitle.length > 120) {
      errors.title = "Job title must be between 3 and 120 characters.";
    }
    if (trimmedCompany.length < 2 || trimmedCompany.length > 100) {
      errors.company_name = "Company name must be between 2 and 100 characters.";
    }
    if (trimmedLocation.length < 2 || trimmedLocation.length > 100) {
      errors.location = "Location must be between 2 and 100 characters.";
    }
    if (trimmedDescription.length < 30 || trimmedDescription.length > 5000) {
      errors.description = "Description must be between 30 and 5,000 characters.";
    }
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const errors = validate();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      if (errors.title) {
        titleRef.current?.focus();
      } else if (errors.company_name) {
        companyRef.current?.focus();
      } else if (errors.location) {
        locationRef.current?.focus();
      } else if (errors.description) {
        descriptionRef.current?.focus();
      }
      return;
    }

    await onSubmit({
      title: title.trim(),
      company_name: companyName.trim(),
      location: location.trim(),
      work_mode: workMode,
      employment_type: employmentType,
      description: description.trim(),
      status,
    });
  }

  const trimmedDescriptionLength = description.trim().length;

  return (
    <form onSubmit={handleSubmit} noValidate className={styles.form}>
      {submitError && (
        <Alert
          tone="danger"
          title={mode === "create" ? "Could not publish job" : "Could not save changes"}
          message={submitError}
          role="alert"
        />
      )}

      <FormField
        ref={titleRef}
        id="job-title"
        name="title"
        type="text"
        label="Job title"
        hint="3 to 120 characters."
        required
        minLength={3}
        maxLength={120}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        error={fieldErrors.title}
        disabled={isSubmitting}
      />

      <div className={styles.row}>
        <FormField
          ref={companyRef}
          id="job-company"
          name="company_name"
          type="text"
          label="Company name"
          hint="2 to 100 characters."
          required
          minLength={2}
          maxLength={100}
          value={companyName}
          onChange={(event) => setCompanyName(event.target.value)}
          error={fieldErrors.company_name}
          disabled={isSubmitting}
        />

        <FormField
          ref={locationRef}
          id="job-location"
          name="location"
          type="text"
          label="Location"
          hint="City, region, or country (2 to 100 characters)."
          required
          minLength={2}
          maxLength={100}
          value={location}
          onChange={(event) => setLocation(event.target.value)}
          error={fieldErrors.location}
          disabled={isSubmitting}
        />
      </div>

      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor="job-work-mode" className={styles.label}>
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
            {WORK_MODES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.field}>
          <label htmlFor="job-employment-type" className={styles.label}>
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
            {EMPLOYMENT_TYPES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        {mode === "edit" && (
          <div className={styles.field}>
            <label htmlFor="job-status" className={styles.label}>
              Posting status
            </label>
            <select
              id="job-status"
              name="status"
              className={styles.select}
              value={status}
              onChange={(event) => setStatus(event.target.value as JobStatus)}
              disabled={isSubmitting}
            >
              {JOB_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className={styles.field}>
        <label htmlFor="job-description" className={styles.label}>
          Job description
        </label>
        <textarea
          ref={descriptionRef}
          id="job-description"
          name="description"
          className={`${styles.textarea} ${fieldErrors.description ? styles.inputError : ""}`}
          required
          minLength={30}
          maxLength={5000}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          aria-invalid={fieldErrors.description ? "true" : undefined}
          aria-describedby={
            fieldErrors.description ? "job-description-error job-description-hint" : "job-description-hint"
          }
          disabled={isSubmitting}
        />
        <div className={styles.hintRow}>
          <p id="job-description-hint" className={styles.hint}>
            30 to 5,000 characters. Describe responsibilities, requirements, and team details.
          </p>
          <p className={styles.hint} aria-live="polite">
            {trimmedDescriptionLength} / 5,000
          </p>
        </div>
        {fieldErrors.description && (
          <p id="job-description-error" className={styles.error} role="alert">
            {fieldErrors.description}
          </p>
        )}
      </div>

      <div className={styles.actions}>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? mode === "create"
              ? "Publishing job..."
              : "Saving changes..."
            : mode === "create"
              ? "Publish job"
              : "Save changes"}
        </Button>
        <LinkButton to={cancelTo} variant="secondary">
          Cancel
        </LinkButton>
      </div>
    </form>
  );
}
