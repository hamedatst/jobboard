import { useState, type SubmitEvent } from 'react';
import { Button, ButtonLink } from '../../components/ui/Button';
import { SearchIcon } from '../../components/ui/icons';
import { SelectField } from '../../components/ui/SelectField';
import { TextField } from '../../components/ui/TextField';
import {
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type EmploymentType,
  type JobSearch,
  type WorkMode,
} from '../../types/jobs';
import { EMPLOYMENT_TYPE_FILTER_OPTIONS, WORK_MODE_FILTER_OPTIONS } from './jobOptions';
import { hasActiveFilters } from './jobSearchParams';
import styles from './JobSearchForm.module.css';

interface JobSearchFormProps {
  /** The search currently shown; the form starts with these values. */
  search: JobSearch;
  onSearch: (search: JobSearch) => void;
}

function asWorkMode(value: string): WorkMode | null {
  return (WORK_MODES as readonly string[]).includes(value) ? (value as WorkMode) : null;
}

function asEmploymentType(value: string): EmploymentType | null {
  return (EMPLOYMENT_TYPES as readonly string[]).includes(value) ? (value as EmploymentType) : null;
}

/**
 * Search text and filters. Results update when the form is submitted, never while typing or
 * choosing, so the page does not change unexpectedly.
 */
export function JobSearchForm({ search, onSearch }: JobSearchFormProps) {
  const [query, setQuery] = useState(search.query);
  const [location, setLocation] = useState(search.location);
  const [workMode, setWorkMode] = useState<string>(search.workMode ?? '');
  const [employmentType, setEmploymentType] = useState<string>(search.employmentType ?? '');

  function handleSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    onSearch({
      query: query.trim(),
      location: location.trim(),
      workMode: asWorkMode(workMode),
      employmentType: asEmploymentType(employmentType),
      page: 1,
    });
  }

  return (
    <form role="search" aria-label="Jobs" className={styles.form} onSubmit={handleSubmit}>
      <div className={styles.fields}>
        <div className={styles.wide}>
          <TextField
            label="Job title or company"
            name="q"
            type="search"
            enterKeyHint="search"
            maxLength={200}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
        </div>
        <TextField
          label="Location"
          name="location"
          type="search"
          enterKeyHint="search"
          maxLength={100}
          value={location}
          onChange={(event) => {
            setLocation(event.target.value);
          }}
        />
        <SelectField
          label="Work mode"
          name="work_mode"
          options={WORK_MODE_FILTER_OPTIONS}
          value={workMode}
          onChange={(event) => {
            setWorkMode(event.target.value);
          }}
        />
        <SelectField
          label="Employment type"
          name="employment_type"
          options={EMPLOYMENT_TYPE_FILTER_OPTIONS}
          value={employmentType}
          onChange={(event) => {
            setEmploymentType(event.target.value);
          }}
        />
      </div>
      <div className={styles.actions}>
        <Button type="submit" icon={<SearchIcon />}>
          Search jobs
        </Button>
        {hasActiveFilters(search) ? (
          <ButtonLink to="/jobs" variant="secondary">
            Clear filters
          </ButtonLink>
        ) : null}
      </div>
    </form>
  );
}
