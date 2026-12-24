import { useId } from 'react';

import { jobFieldErrors } from '../../api/jobs';
import { useForm } from '../../hooks/useForm';
import {
  EMPLOYMENT_TYPE_OPTIONS,
  JOB_STATUS_OPTIONS,
  WORK_MODE_OPTIONS,
} from '../../jobs/options';
import {
  JOB_TEXT_RULES,
  lengthHint,
  validateJob,
  type JobFormValues,
} from '../../jobs/validation';
import { Alert } from '../feedback/Alert';
import { ChoiceGroup } from '../forms/ChoiceGroup';
import { TextAreaField } from '../forms/TextAreaField';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import { ButtonLink } from '../ui/ButtonLink';
import styles from './JobForm.module.css';

interface JobFormProps {
  initialValues: JobFormValues;
  /** Offers the Published/Closed choice (when editing an existing job). */
  withStatus?: boolean;
  submitLabel: string;
  submittingLabel: string;
  /** Where "Cancel" leads. */
  cancelPath: string;
  /** Saves valid values; rejects with an `ApiError` when the server refuses them. */
  onSubmit: (values: JobFormValues) => Promise<void>;
}

/** The fields of a job posting, used to create and to edit jobs. */
export function JobForm({
  initialValues,
  withStatus = false,
  submitLabel,
  submittingLabel,
  cancelPath,
  onSubmit,
}: JobFormProps) {
  const form = useForm({
    initialValues,
    validate: validateJob,
    onSubmit,
    fieldErrorsFromApi: (error) => jobFieldErrors(error.fieldErrors),
  });
  const { values, errors } = form;
  const id = useId();

  return (
    <form className={styles.form} noValidate onSubmit={form.handleSubmit}>
      {form.formError && <Alert variant="error">{form.formError}</Alert>}
      <p className={styles.required}>All fields are required.</p>

      <section className={styles.section} aria-labelledby={`${id}-role`}>
        <h2 id={`${id}-role`} className={styles.sectionTitle}>
          The role
        </h2>
        <TextField
          label="Job title"
          hint={lengthHint('title')}
          name="title"
          required
          autoComplete="off"
          value={values.title}
          error={errors.title}
          onChange={(event) => {
            form.setValue('title', event.target.value);
          }}
        />
        <div className={styles.columns}>
          <TextField
            label="Company name"
            hint={lengthHint('companyName')}
            name="company_name"
            required
            autoComplete="organization"
            value={values.companyName}
            error={errors.companyName}
            onChange={(event) => {
              form.setValue('companyName', event.target.value);
            }}
          />
          <TextField
            label="Location"
            hint={`For example “Berlin, Germany”. ${lengthHint('location')}`}
            name="location"
            required
            autoComplete="off"
            value={values.location}
            error={errors.location}
            onChange={(event) => {
              form.setValue('location', event.target.value);
            }}
          />
        </div>
        <TextAreaField
          label="Description"
          hint={`Responsibilities, requirements and what you offer. Line breaks are kept. ${lengthHint('description')}`}
          name="description"
          required
          rows={12}
          maxCharacters={JOB_TEXT_RULES.description.max}
          value={values.description}
          error={errors.description}
          onChange={(event) => {
            form.setValue('description', event.target.value);
          }}
        />
      </section>

      <section className={styles.section} aria-labelledby={`${id}-conditions`}>
        <h2 id={`${id}-conditions`} className={styles.sectionTitle}>
          Working conditions
        </h2>
        <ChoiceGroup
          legend="Work mode"
          name="work_mode"
          options={WORK_MODE_OPTIONS}
          value={values.workMode}
          error={errors.workMode}
          required
          onChange={(value) => {
            form.setValue('workMode', value);
          }}
        />
        <ChoiceGroup
          legend="Employment type"
          name="employment_type"
          options={EMPLOYMENT_TYPE_OPTIONS}
          value={values.employmentType}
          error={errors.employmentType}
          required
          onChange={(value) => {
            form.setValue('employmentType', value);
          }}
        />
      </section>

      {withStatus && (
        <section className={styles.section} aria-labelledby={`${id}-visibility`}>
          <h2 id={`${id}-visibility`} className={styles.sectionTitle}>
            Visibility
          </h2>
          <ChoiceGroup
            legend="Status"
            name="status"
            options={JOB_STATUS_OPTIONS}
            value={values.status}
            error={errors.status}
            required
            onChange={(value) => {
              form.setValue('status', value);
            }}
          />
        </section>
      )}

      <div className={styles.actions}>
        <Button type="submit" isLoading={form.isSubmitting}>
          {form.isSubmitting ? submittingLabel : submitLabel}
        </Button>
        <ButtonLink to={cancelPath} variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}
