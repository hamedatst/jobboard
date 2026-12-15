import { fetchJob } from '../../api/jobs';
import { submitApplication } from '../../api/applications';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { TextAreaField } from '../../components/ui/TextAreaField';
import { TextField } from '../../components/ui/TextField';
import { useForm, type SubmitFailure } from '../../hooks/useForm';
import { FormErrorAlert } from '../auth/FormErrorAlert';
import type { ActiveSession } from '../auth/useSession';
import { characterCount } from '../jobs/jobValidation';
import { describeApplicationFailure, isConflict } from './applicationErrors';
import {
  COVER_LETTER_LENGTH,
  EMPTY_APPLICATION_FORM,
  toApplicationInput,
  validateApplication,
  type ApplicationFormValues,
} from './applicationValidation';
import { isNotFound, isUnauthenticated } from '../jobs/jobErrors';
import styles from './ApplicationForm.module.css';

/** What happened to a submission that did not end with an error message in the form. */
export type ApplicationOutcome = 'submitted' | 'already-applied' | 'closed';

interface ApplicationFormProps {
  jobId: number;
  session: ActiveSession;
  onOutcome: (outcome: ApplicationOutcome) => void;
}

const numberFormat = new Intl.NumberFormat('en');

const UNCLEAR_CONFLICT: SubmitFailure<keyof ApplicationFormValues> = {
  formError: {
    title: 'Your application was not accepted',
    description:
      'You may have applied for this job already, or it may have closed. Check My applications.',
  },
};

/**
 * HTTP 409 means a duplicate application or a closed job. Checking the job again tells which,
 * without depending on the wording of the API's message.
 */
async function explainConflict(
  jobId: number,
  accessToken: string,
): Promise<ApplicationOutcome | null> {
  try {
    const job = await fetchJob(jobId, { accessToken });
    return job.status === 'Closed' ? 'closed' : 'already-applied';
  } catch (error) {
    // A closed job is hidden from candidates (404), which also means it was closed.
    return isNotFound(error) ? 'closed' : null;
  }
}

/** Cover letter and optional résumé link for applying to a published job. */
export function ApplicationForm({ jobId, session, onOutcome }: ApplicationFormProps) {
  const { values, fieldErrors, formError, isSubmitting, setValue, handleSubmit } =
    useForm<ApplicationFormValues>({
      initialValues: EMPTY_APPLICATION_FORM,
      validate: validateApplication,
      submit: async (submitted) => {
        try {
          await submitApplication(session.accessToken, jobId, toApplicationInput(submitted));
          onOutcome('submitted');
          return undefined;
        } catch (error) {
          if (isUnauthenticated(error)) {
            session.expireSession();
            return undefined;
          }
          if (isConflict(error)) {
            const outcome = await explainConflict(jobId, session.accessToken);
            if (outcome === null) {
              return UNCLEAR_CONFLICT;
            }
            onOutcome(outcome);
            return undefined;
          }
          return describeApplicationFailure(error);
        }
      },
    });
  const length = numberFormat.format(characterCount(values.coverLetter));

  return (
    <form className={styles.form} noValidate onSubmit={handleSubmit}>
      <FormErrorAlert message={formError} />
      <TextAreaField
        label="Cover letter"
        name="coverLetter"
        hint={`${String(COVER_LETTER_LENGTH.min)} to ${numberFormat.format(COVER_LETTER_LENGTH.max)} characters. Tell the employer why you are a good fit. Currently ${length}.`}
        required
        rows={8}
        value={values.coverLetter}
        onChange={(event) => {
          setValue('coverLetter', event.target.value);
        }}
        error={fieldErrors.coverLetter}
      />
      <TextField
        label="Résumé link (optional)"
        name="resumeUrl"
        type="url"
        inputMode="url"
        autoComplete="url"
        hint="A web address where the employer can view your résumé, starting with https://."
        value={values.resumeUrl}
        onChange={(event) => {
          setValue('resumeUrl', event.target.value);
        }}
        error={fieldErrors.resumeUrl}
      />
      <div>
        <Button type="submit" icon={isSubmitting ? <Spinner /> : undefined}>
          {isSubmitting ? 'Submitting…' : 'Submit application'}
        </Button>
      </div>
    </form>
  );
}
