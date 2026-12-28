import { useState, type SubmitEvent } from 'react';

import { EMPLOYMENT_TYPES, WORK_MODES, type JobSearchFilters } from '../../types/job';
import { SEARCH_TEXT_MAX_LENGTH } from '../../jobs/searchParams';
import { SelectField, type SelectOption } from '../forms/SelectField';
import { TextField } from '../forms/TextField';
import { Button } from '../ui/Button';
import styles from './JobSearchForm.module.css';

const ANY = '';

const WORK_MODE_CHOICES: readonly SelectOption[] = [
  { value: ANY, label: 'Any work mode' },
  ...WORK_MODES.map((mode) => ({ value: mode, label: mode })),
];

const EMPLOYMENT_TYPE_CHOICES: readonly SelectOption[] = [
  { value: ANY, label: 'Any employment type' },
  ...EMPLOYMENT_TYPES.map((type) => ({ value: type, label: type })),
];

function findOption<T extends string>(options: readonly T[], value: string): T | null {
  return options.find((option) => option === value) ?? null;
}

interface JobSearchFormProps {
  /** The filters of the search being shown. */
  filters: JobSearchFilters;
  onSearch: (filters: JobSearchFilters) => void;
}

/**
 * Search text and filters of the public job search. Changes apply when the
 * form is submitted, so that results do not change while the user types.
 */
export function JobSearchForm({ filters, onSearch }: JobSearchFormProps) {
  const [draft, setDraft] = useState(filters);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch(draft);
  }

  return (
    <form role="search" aria-label="Jobs" className={styles.form} onSubmit={handleSubmit}>
      <TextField
        label="Keywords"
        hint="Job title or company name"
        name="q"
        type="search"
        maxLength={SEARCH_TEXT_MAX_LENGTH}
        value={draft.q}
        onChange={(event) => {
          setDraft({ ...draft, q: event.target.value });
        }}
      />
      <TextField
        label="Location"
        hint="City, region or country"
        name="location"
        type="search"
        maxLength={SEARCH_TEXT_MAX_LENGTH}
        value={draft.location}
        onChange={(event) => {
          setDraft({ ...draft, location: event.target.value });
        }}
      />
      <SelectField
        label="Work mode"
        name="work_mode"
        options={WORK_MODE_CHOICES}
        value={draft.workMode ?? ANY}
        onChange={(event) => {
          setDraft({ ...draft, workMode: findOption(WORK_MODES, event.target.value) });
        }}
      />
      <SelectField
        label="Employment type"
        name="employment_type"
        options={EMPLOYMENT_TYPE_CHOICES}
        value={draft.employmentType ?? ANY}
        onChange={(event) => {
          setDraft({ ...draft, employmentType: findOption(EMPLOYMENT_TYPES, event.target.value) });
        }}
      />
      <Button type="submit" className={styles.submit}>
        Search jobs
      </Button>
    </form>
  );
}
