import { useState } from 'react';

import { APPLICATION_STATUS_OPTIONS, parseApplicationStatus } from '../../applications/options';
import type { ApplicationStatus } from '../../types/application';
import { SelectField } from '../forms/SelectField';
import { Button } from '../ui/Button';
import styles from './ApplicationStatusForm.module.css';

interface ApplicationStatusFormProps {
  /** The current status of the application. */
  status: ApplicationStatus;
  /** Names the application in the button's accessible name, e.g. the applicant's email. */
  applicantName: string;
  isUpdating: boolean;
  onUpdate: (status: ApplicationStatus) => void;
}

/** Lets the employer choose a new status for an application and save it. */
export function ApplicationStatusForm({
  status,
  applicantName,
  isUpdating,
  onUpdate,
}: ApplicationStatusFormProps) {
  const [selected, setSelected] = useState(status);

  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!isUpdating) {
          onUpdate(selected);
        }
      }}
    >
      <SelectField
        label="Change status"
        className={styles.select}
        options={APPLICATION_STATUS_OPTIONS}
        value={selected}
        onChange={(event) => {
          setSelected(parseApplicationStatus(event.target.value) ?? selected);
        }}
      />
      <Button
        type="submit"
        variant="secondary"
        isLoading={isUpdating}
        aria-label={`${isUpdating ? 'Updating status' : 'Update status'} for ${applicantName}`}
      >
        {isUpdating ? 'Updating…' : 'Update status'}
      </Button>
    </form>
  );
}
