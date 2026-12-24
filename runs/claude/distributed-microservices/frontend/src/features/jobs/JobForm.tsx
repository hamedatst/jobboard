import { RadioCardGroup } from '../../components/form/RadioCardGroup';
import { SelectField } from '../../components/form/SelectField';
import { TextAreaField } from '../../components/form/TextAreaField';
import { TextField } from '../../components/form/TextField';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { useValidatedForm } from '../../forms/useValidatedForm';
import styles from './JobForm.module.css';
import { EMPLOYMENT_TYPE_OPTIONS, JOB_STATUS_OPTIONS, WORK_MODE_OPTIONS } from './jobOptions';
import {
  JOB_TEXT_LIMITS,
  type JobDraft,
  type JobField,
  SERVER_JOB_FIELD_MESSAGES,
  validateJob,
} from './jobValidation';

const FIELDS: readonly JobField[] = [
  'title',
  'companyName',
  'location',
  'workMode',
  'employmentType',
  'description',
  'status',
];

interface JobFormProps {
  initialDraft: JobDraft;
  /** Offers the Published/Closed choice (when editing an existing job). */
  includeStatus?: boolean;
  submitLabel: string;
  submittingLabel: string;
  /** Where "Cancel" leads. */
  cancelTo: string;
  /** Saves the validated draft; a rejection is shown as form or field errors. */
  onSubmit: (draft: JobDraft) => Promise<unknown>;
}

function limitHint(field: keyof typeof JOB_TEXT_LIMITS, prefix?: string): string {
  const { min, max } = JOB_TEXT_LIMITS[field];
  const range = `${min.toLocaleString('en')}–${max.toLocaleString('en')} characters`;
  return prefix ? `${prefix} ${range}.` : `${range}.`;
}

/** Create/edit form for a job posting, validated in the browser and by the API. */
export function JobForm({
  initialDraft,
  includeStatus = false,
  submitLabel,
  submittingLabel,
  cancelTo,
  onSubmit,
}: JobFormProps) {
  const form = useValidatedForm({
    initialValues: initialDraft,
    fields: FIELDS,
    validate: validateJob,
    serverFieldMessages: SERVER_JOB_FIELD_MESSAGES,
    onSubmit,
  });
  const { values, errors } = form;

  return (
    <form className={styles.form} noValidate onSubmit={form.handleSubmit}>
      {form.formError && <Alert tone="error" title={form.formError} />}

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>The role</legend>
        <TextField
          ref={form.fieldRef('title')}
          label="Job title"
          hint={limitHint('title', 'For example “Backend Engineer”.')}
          name="title"
          autoComplete="off"
          required
          value={values.title}
          onValueChange={(value) => {
            form.setValue('title', value);
          }}
          error={errors.title}
        />
        <div className={styles.columns}>
          <TextField
            ref={form.fieldRef('companyName')}
            label="Company name"
            hint={limitHint('companyName')}
            name="company_name"
            autoComplete="organization"
            required
            value={values.companyName}
            onValueChange={(value) => {
              form.setValue('companyName', value);
            }}
            error={errors.companyName}
          />
          <TextField
            ref={form.fieldRef('location')}
            label="Location"
            hint={limitHint('location', 'City, region or country.')}
            name="location"
            autoComplete="off"
            required
            value={values.location}
            onValueChange={(value) => {
              form.setValue('location', value);
            }}
            error={errors.location}
          />
        </div>
        <div className={styles.columns}>
          <SelectField
            ref={form.fieldRef('workMode')}
            label="Work mode"
            name="work_mode"
            placeholder="Choose a work mode"
            required
            options={WORK_MODE_OPTIONS}
            value={values.workMode}
            onValueChange={(value) => {
              form.setValue('workMode', value);
            }}
            error={errors.workMode}
          />
          <SelectField
            ref={form.fieldRef('employmentType')}
            label="Employment type"
            name="employment_type"
            placeholder="Choose an employment type"
            required
            options={EMPLOYMENT_TYPE_OPTIONS}
            value={values.employmentType}
            onValueChange={(value) => {
              form.setValue('employmentType', value);
            }}
            error={errors.employmentType}
          />
        </div>
      </fieldset>

      <fieldset className={styles.section}>
        <legend className={styles.sectionTitle}>Description</legend>
        <TextAreaField
          ref={form.fieldRef('description')}
          label="Job description"
          hint={limitHint(
            'description',
            'Describe the responsibilities, requirements and what you offer.',
          )}
          name="description"
          rows={12}
          required
          characterLimit={JOB_TEXT_LIMITS.description.max}
          value={values.description}
          onValueChange={(value) => {
            form.setValue('description', value);
          }}
          error={errors.description}
        />
      </fieldset>

      {includeStatus && (
        <div className={styles.section}>
          <RadioCardGroup
            ref={form.fieldRef('status')}
            legend="Status"
            legendClassName={styles.sectionTitle}
            name="status"
            options={JOB_STATUS_OPTIONS}
            value={values.status}
            onValueChange={(value) => {
              form.setValue('status', value);
            }}
            error={errors.status}
          />
        </div>
      )}

      <div className={styles.actions}>
        <Button type="submit" isLoading={form.isSubmitting} loadingText={submittingLabel}>
          {submitLabel}
        </Button>
        <ButtonLink to={cancelTo} variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}
