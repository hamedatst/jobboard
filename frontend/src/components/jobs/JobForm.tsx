import { useState, type FormEvent } from "react";
import {
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  WORK_MODES,
  type EmploymentType,
  type JobStatus,
  type WorkMode,
} from "../../types/job";
import { focusFirstInvalidField } from "../../utils/focus";
import { validateTextLength } from "../../utils/validation";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { ButtonLink } from "../ui/ButtonLink";
import { FormField } from "../ui/FormField";
import { SelectField } from "../ui/SelectField";
import { TextAreaField } from "../ui/TextAreaField";
import styles from "./JobForm.module.css";

export interface JobFormValues {
  title: string;
  company_name: string;
  location: string;
  work_mode: WorkMode;
  employment_type: EmploymentType;
  description: string;
  status: JobStatus;
}

export interface JobFormProps {
  mode: "create" | "edit";
  initialValues: JobFormValues;
  isSubmitting: boolean;
  submitError: string | null;
  onSubmit: (values: JobFormValues) => Promise<void>;
  cancelTo: string;
}

interface FieldErrors {
  title: string | null;
  company_name: string | null;
  location: string | null;
  description: string | null;
}

const WORK_MODE_OPTIONS = WORK_MODES.map((m) => ({ value: m, label: m }));
const EMPLOYMENT_TYPE_OPTIONS = EMPLOYMENT_TYPES.map((t) => ({ value: t, label: t }));
const STATUS_OPTIONS = JOB_STATUSES.map((s) => ({ value: s, label: s }));

export function JobForm({
  mode,
  initialValues,
  isSubmitting,
  submitError,
  onSubmit,
  cancelTo,
}: JobFormProps) {
  const [values, setValues] = useState<JobFormValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>({
    title: null,
    company_name: null,
    location: null,
    description: null,
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors: FieldErrors = {
      title: validateTextLength(values.title, { label: "Title", min: 3, max: 120 }),
      company_name: validateTextLength(values.company_name, {
        label: "Company name",
        min: 2,
        max: 100,
      }),
      location: validateTextLength(values.location, { label: "Location", min: 2, max: 100 }),
      description: validateTextLength(values.description, {
        label: "Description",
        min: 30,
        max: 5000,
      }),
    };
    setErrors(nextErrors);

    if (
      focusFirstInvalidField([
        { id: "job-title", error: nextErrors.title },
        { id: "job-company", error: nextErrors.company_name },
        { id: "job-location", error: nextErrors.location },
        { id: "job-description", error: nextErrors.description },
      ])
    ) {
      return;
    }

    await onSubmit({
      ...values,
      title: values.title.trim(),
      company_name: values.company_name.trim(),
      location: values.location.trim(),
      description: values.description.trim(),
    });
  }

  return (
    <form onSubmit={handleSubmit} className={styles.form} noValidate>
      {submitError && (
        <Alert variant="error" title="Could not save job posting">
          {submitError}
        </Alert>
      )}

      <FormField
        id="job-title"
        name="title"
        label="Job title"
        placeholder="e.g., Senior Backend Engineer"
        hint="3 to 120 characters."
        value={values.title}
        onChange={(event) => {
          setValues((prev) => ({ ...prev, title: event.target.value }));
          if (errors.title) setErrors((prev) => ({ ...prev, title: null }));
        }}
        error={errors.title}
        disabled={isSubmitting}
        required
      />

      <div className={styles.row}>
        <FormField
          id="job-company"
          name="company_name"
          label="Company name"
          placeholder="e.g., Acme Analytics"
          hint="2 to 100 characters."
          value={values.company_name}
          onChange={(event) => {
            setValues((prev) => ({ ...prev, company_name: event.target.value }));
            if (errors.company_name) setErrors((prev) => ({ ...prev, company_name: null }));
          }}
          error={errors.company_name}
          disabled={isSubmitting}
          required
        />

        <FormField
          id="job-location"
          name="location"
          label="Location"
          placeholder="e.g., Ferrara, Italy"
          hint="2 to 100 characters."
          value={values.location}
          onChange={(event) => {
            setValues((prev) => ({ ...prev, location: event.target.value }));
            if (errors.location) setErrors((prev) => ({ ...prev, location: null }));
          }}
          error={errors.location}
          disabled={isSubmitting}
          required
        />
      </div>

      <div className={styles.row}>
        <SelectField
          id="job-work-mode"
          name="work_mode"
          label="Work mode"
          options={WORK_MODE_OPTIONS}
          value={values.work_mode}
          onChange={(event) =>
            setValues((prev) => ({ ...prev, work_mode: event.target.value as WorkMode }))
          }
          disabled={isSubmitting}
          required
        />

        <SelectField
          id="job-employment-type"
          name="employment_type"
          label="Employment type"
          options={EMPLOYMENT_TYPE_OPTIONS}
          value={values.employment_type}
          onChange={(event) =>
            setValues((prev) => ({
              ...prev,
              employment_type: event.target.value as EmploymentType,
            }))
          }
          disabled={isSubmitting}
          required
        />
      </div>

      {mode === "edit" && (
        <SelectField
          id="job-status"
          name="status"
          label="Posting status"
          hint="Closing a job removes it from public search results while keeping existing applications."
          options={STATUS_OPTIONS}
          value={values.status}
          onChange={(event) =>
            setValues((prev) => ({ ...prev, status: event.target.value as JobStatus }))
          }
          disabled={isSubmitting}
          required
        />
      )}

      <TextAreaField
        id="job-description"
        name="description"
        label="Job description"
        placeholder="Describe the role, responsibilities, qualifications, and team context…"
        hint="30 to 5,000 characters"
        characterCount={values.description.trim().length}
        maxCharacters={5000}
        className={styles.textarea}
        value={values.description}
        onChange={(event) => {
          setValues((prev) => ({ ...prev, description: event.target.value }));
          if (errors.description) setErrors((prev) => ({ ...prev, description: null }));
        }}
        error={errors.description}
        disabled={isSubmitting}
        required
      />

      <div className={styles.actions}>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? mode === "create"
              ? "Publishing job…"
              : "Saving changes…"
            : mode === "create"
              ? "Publish job"
              : "Save changes"}
        </Button>
        <ButtonLink to={cancelTo} variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}
