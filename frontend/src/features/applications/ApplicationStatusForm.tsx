import { type SubmitEvent, useId, useState } from 'react';

import { errorMessage } from '../../api/httpClient';
import { isOneOf } from '../../api/parse';
import fieldStyles from '../../components/form/Field.module.css';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { APPLICATION_STATUSES, type ApplicationStatus } from '../../types/applications';
import { cx } from '../../utils/classNames';
import styles from './ApplicationStatusForm.module.css';

interface ApplicationStatusFormProps {
  status: ApplicationStatus;
  /** Who applied, to give the control an unambiguous accessible name. */
  applicantName: string;
  /** Saves the new status; rejects with an `ApiError` when the change fails. */
  onSave: (status: ApplicationStatus) => Promise<void>;
}

/** Lets the job's employer set an application to Submitted, Reviewed or Rejected. */
export function ApplicationStatusForm({
  status,
  applicantName,
  onSave,
}: ApplicationStatusFormProps) {
  const selectId = useId();
  const [selected, setSelected] = useState(status);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  async function save() {
    setError(null);
    if (selected === status) {
      setMessage(`The status is already ${status}.`);
      return;
    }
    setIsSaving(true);
    setMessage('');
    try {
      await onSave(selected);
      setMessage(`Status changed to ${selected}.`);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setIsSaving(false);
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSaving) {
      void save();
    }
  }

  return (
    <form className={styles.form} onSubmit={handleSubmit}>
      <div className={styles.row}>
        <div className={styles.field}>
          <label htmlFor={selectId} className={fieldStyles.label}>
            Application status
          </label>
          <select
            id={selectId}
            className={cx(fieldStyles.input, fieldStyles.select)}
            value={selected}
            aria-label={`Application status for ${applicantName}`}
            onChange={(event) => {
              const { value } = event.target;
              if (isOneOf(APPLICATION_STATUSES, value)) {
                setSelected(value);
                setMessage('');
              }
            }}
          >
            {APPLICATION_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="submit"
          variant="secondary"
          isLoading={isSaving}
          loadingText="Saving…"
          aria-label={isSaving ? undefined : `Save status for ${applicantName}`}
        >
          Save status
        </Button>
      </div>
      {error && <Alert tone="error" title={error} />}
      <p role="status" className={styles.message}>
        {message}
      </p>
    </form>
  );
}
