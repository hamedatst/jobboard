import { TextAreaField } from '../../components/form/TextAreaField';
import { TextField } from '../../components/form/TextField';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { useValidatedForm } from '../../forms/useValidatedForm';
import styles from './ApplicationForm.module.css';
import {
  type ApplicationDraft,
  type ApplicationField,
  COVER_LETTER_LIMITS,
  EMPTY_APPLICATION_DRAFT,
  SERVER_APPLICATION_FIELD_MESSAGES,
  validateApplication,
} from './applicationValidation';

const FIELDS: readonly ApplicationField[] = ['coverLetter', 'resumeUrl'];

const numberFormat = new Intl.NumberFormat('en');
const COVER_LETTER_HINT = `Tell the employer why you’re a good fit (${numberFormat.format(COVER_LETTER_LIMITS.min)}–${numberFormat.format(COVER_LETTER_LIMITS.max)} characters).`;

interface ApplicationFormProps {
  /** Sends the validated draft; a rejection is shown as form or field errors. */
  onSubmit: (draft: ApplicationDraft) => Promise<unknown>;
}

/** Cover letter and optional résumé link, validated in the browser and by the API. */
export function ApplicationForm({ onSubmit }: ApplicationFormProps) {
  const form = useValidatedForm({
    initialValues: EMPTY_APPLICATION_DRAFT,
    fields: FIELDS,
    validate: validateApplication,
    serverFieldMessages: SERVER_APPLICATION_FIELD_MESSAGES,
    onSubmit,
  });
  const { values, errors } = form;

  return (
    <form className={styles.form} noValidate onSubmit={form.handleSubmit}>
      {form.formError && <Alert tone="error" title={form.formError} />}
      <TextAreaField
        ref={form.fieldRef('coverLetter')}
        label="Cover letter"
        hint={COVER_LETTER_HINT}
        name="cover_letter"
        rows={8}
        required
        characterLimit={COVER_LETTER_LIMITS.max}
        value={values.coverLetter}
        onValueChange={(value) => {
          form.setValue('coverLetter', value);
        }}
        error={errors.coverLetter}
      />
      <TextField
        ref={form.fieldRef('resumeUrl')}
        label="Résumé link (optional)"
        hint="A web address where the employer can read your résumé, starting with https://. File uploads aren’t supported."
        name="resume_url"
        type="url"
        inputMode="url"
        autoComplete="url"
        spellCheck={false}
        value={values.resumeUrl}
        onValueChange={(value) => {
          form.setValue('resumeUrl', value);
        }}
        error={errors.resumeUrl}
      />
      <Button type="submit" isLoading={form.isSubmitting} loadingText="Submitting…">
        Submit application
      </Button>
    </form>
  );
}
