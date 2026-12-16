import { Button, ButtonLink } from '../../components/ui/Button';
import { FormErrorAlert } from '../../components/ui/FormErrorAlert';
import { SelectField } from '../../components/ui/SelectField';
import { Spinner } from '../../components/ui/Spinner';
import { TextAreaField } from '../../components/ui/TextAreaField';
import { TextField } from '../../components/ui/TextField';
import { useForm } from '../../hooks/useForm';
import { characterCount, formatNumber } from '../../lib/format';
import { isUnauthenticated } from '../../lib/requestErrors';
import type { JobInput } from '../../types/jobs';
import { useSession } from '../auth/useSession';
import { describeJobSaveFailure } from './jobErrors';
import { EMPLOYMENT_TYPE_FORM_OPTIONS, WORK_MODE_FORM_OPTIONS } from './jobOptions';
import { JOB_TEXT_RULES, toJobInput, validateJob, type JobFormValues } from './jobValidation';
import styles from './JobForm.module.css';

interface JobFormProps {
  initialValues: JobFormValues;
  submitLabel: string;
  submittingLabel: string;
  /** Saves the job; rejects with the API error so the form can explain it. */
  save: (input: JobInput) => Promise<void>;
}

function lengthHint(field: keyof typeof JOB_TEXT_RULES): string {
  const { min, max } = JOB_TEXT_RULES[field];
  return `${formatNumber(min)} to ${formatNumber(max)} characters.`;
}

/** Fields of a job posting, shared by the create and edit pages. */
export function JobForm({ initialValues, submitLabel, submittingLabel, save }: JobFormProps) {
  const session = useSession();
  const { values, fieldErrors, formError, isSubmitting, setValue, handleSubmit } =
    useForm<JobFormValues>({
      initialValues,
      validate: validateJob,
      submit: async (submitted) => {
        try {
          await save(toJobInput(submitted));
          return undefined;
        } catch (error) {
          if (isUnauthenticated(error)) {
            session?.expireSession();
            return undefined;
          }
          return describeJobSaveFailure(error);
        }
      },
    });
  const descriptionLength = formatNumber(characterCount(values.description));

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit}>
      <FormErrorAlert message={formError} />
      <p className={styles.requiredNote}>All fields are required.</p>
      <TextField
        label="Job title"
        name="title"
        hint={lengthHint('title')}
        required
        value={values.title}
        onChange={(event) => {
          setValue('title', event.target.value);
        }}
        error={fieldErrors.title}
      />
      <div className={styles.pair}>
        <TextField
          label="Company name"
          name="companyName"
          hint={lengthHint('companyName')}
          autoComplete="organization"
          required
          value={values.companyName}
          onChange={(event) => {
            setValue('companyName', event.target.value);
          }}
          error={fieldErrors.companyName}
        />
        <TextField
          label="Location"
          name="location"
          hint={`City or “Remote”, ${lengthHint('location')}`}
          required
          value={values.location}
          onChange={(event) => {
            setValue('location', event.target.value);
          }}
          error={fieldErrors.location}
        />
      </div>
      <div className={styles.pair}>
        <SelectField
          label="Work mode"
          name="workMode"
          options={WORK_MODE_FORM_OPTIONS}
          required
          value={values.workMode}
          onChange={(event) => {
            setValue('workMode', event.target.value);
          }}
          error={fieldErrors.workMode}
        />
        <SelectField
          label="Employment type"
          name="employmentType"
          options={EMPLOYMENT_TYPE_FORM_OPTIONS}
          required
          value={values.employmentType}
          onChange={(event) => {
            setValue('employmentType', event.target.value);
          }}
          error={fieldErrors.employmentType}
        />
      </div>
      <TextAreaField
        label="Description"
        name="description"
        hint={`${lengthHint('description')} Describe the role, responsibilities, and requirements. Currently ${descriptionLength}.`}
        required
        rows={10}
        value={values.description}
        onChange={(event) => {
          setValue('description', event.target.value);
        }}
        error={fieldErrors.description}
      />
      <div className={styles.actions}>
        <Button type="submit" icon={isSubmitting ? <Spinner /> : undefined}>
          {isSubmitting ? submittingLabel : submitLabel}
        </Button>
        <ButtonLink to="/employer/jobs" variant="secondary">
          Cancel
        </ButtonLink>
      </div>
    </form>
  );
}
