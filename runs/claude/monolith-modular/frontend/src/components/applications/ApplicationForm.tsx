import { applicationFieldErrors } from '../../api/applications';
import {
  COVER_LETTER_HINT,
  COVER_LETTER_LENGTH,
  EMPTY_APPLICATION_FORM,
  RESUME_URL_HINT,
  toSubmission,
  validateApplication,
} from '../../applications/validation';
import { useForm } from '../../hooks/useForm';
import type { ApplicationSubmission } from '../../types/application';
import { Alert } from '../feedback/Alert';
import { TextAreaField } from '../forms/TextAreaField';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import styles from './ApplicationForm.module.css';

interface ApplicationFormProps {
  /** Sends the application; rejects with an `ApiError` when the server refuses it. */
  onSubmit: (submission: ApplicationSubmission) => Promise<void>;
}

/**
 * The cover letter and optional résumé link of an application. Refusals of
 * the server, e.g. a job closed in the meantime, are shown above the fields.
 */
export function ApplicationForm({ onSubmit }: ApplicationFormProps) {
  const form = useForm({
    initialValues: EMPTY_APPLICATION_FORM,
    validate: validateApplication,
    onSubmit: (values) => onSubmit(toSubmission(values)),
    fieldErrorsFromApi: (error) => applicationFieldErrors(error.fieldErrors),
  });
  const { values, errors } = form;

  return (
    <form className={styles.form} noValidate onSubmit={form.handleSubmit}>
      {form.formError && <Alert variant="error">{form.formError}</Alert>}
      <TextAreaField
        label="Cover letter"
        hint={COVER_LETTER_HINT}
        name="cover_letter"
        required
        rows={8}
        maxCharacters={COVER_LETTER_LENGTH.max}
        value={values.coverLetter}
        error={errors.coverLetter}
        onChange={(event) => {
          form.setValue('coverLetter', event.target.value);
        }}
      />
      <TextField
        label="Résumé URL (optional)"
        hint={RESUME_URL_HINT}
        name="resume_url"
        type="url"
        inputMode="url"
        autoComplete="url"
        spellCheck={false}
        value={values.resumeUrl}
        error={errors.resumeUrl}
        onChange={(event) => {
          form.setValue('resumeUrl', event.target.value);
        }}
      />
      <Button type="submit" fullWidth isLoading={form.isSubmitting}>
        {form.isSubmitting ? 'Submitting application…' : 'Submit application'}
      </Button>
    </form>
  );
}
