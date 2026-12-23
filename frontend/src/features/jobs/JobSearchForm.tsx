import { type SubmitEvent, useState } from 'react';

import { searchQuery } from '../../api/jobsApi';
import { SelectField } from '../../components/form/SelectField';
import { TextField } from '../../components/form/TextField';
import { Button } from '../../components/ui/Button';
import { SearchIcon } from '../../components/ui/icons';
import type { EmploymentType, JobSearch, WorkMode } from '../../types/jobs';
import styles from './JobSearchForm.module.css';
import { EMPLOYMENT_TYPE_OPTIONS, WORK_MODE_OPTIONS } from './jobOptions';
import { MAX_FILTER_LENGTH } from './jobSearchParams';

interface SearchDraft {
  query: string;
  location: string;
  workMode: WorkMode | '';
  employmentType: EmploymentType | '';
}

function toDraft(search: JobSearch): SearchDraft {
  return {
    query: search.query,
    location: search.location,
    workMode: search.workMode ?? '',
    employmentType: search.employmentType ?? '',
  };
}

interface JobSearchFormProps {
  /** The criteria currently shown (from the page URL). */
  search: JobSearch;
  /** Receives the new criteria; a new search always starts on the first page. */
  onSearch: (search: JobSearch) => void;
}

/** Keyword search with location, work mode and employment type filters. */
export function JobSearchForm({ search, onSearch }: JobSearchFormProps) {
  const [draft, setDraft] = useState(() => toDraft(search));
  // Follow criteria changed elsewhere (Back/Forward, "Clear search") without remounting the
  // form, which would lose keyboard focus after a search.
  const searchKey = searchQuery({ ...search, page: 1 });
  const [syncedKey, setSyncedKey] = useState(searchKey);
  if (syncedKey !== searchKey) {
    setSyncedKey(searchKey);
    setDraft(toDraft(search));
  }

  function update<Key extends keyof SearchDraft>(key: Key, value: SearchDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    onSearch({
      query: draft.query.trim(),
      location: draft.location.trim(),
      workMode: draft.workMode || null,
      employmentType: draft.employmentType || null,
      page: 1,
    });
  }

  return (
    <form role="search" aria-label="Jobs" className={styles.form} onSubmit={handleSubmit}>
      <TextField
        className={styles.query}
        label="Job title or company"
        type="search"
        name="q"
        placeholder="e.g. Data analyst"
        maxLength={MAX_FILTER_LENGTH}
        value={draft.query}
        onValueChange={(value) => {
          update('query', value);
        }}
      />
      <TextField
        label="Location"
        type="search"
        name="location"
        placeholder="e.g. Berlin"
        maxLength={MAX_FILTER_LENGTH}
        value={draft.location}
        onValueChange={(value) => {
          update('location', value);
        }}
      />
      <SelectField
        label="Work mode"
        name="work_mode"
        placeholder="Any work mode"
        options={WORK_MODE_OPTIONS}
        value={draft.workMode}
        onValueChange={(value) => {
          update('workMode', value);
        }}
      />
      <SelectField
        label="Employment type"
        name="employment_type"
        placeholder="Any employment type"
        options={EMPLOYMENT_TYPE_OPTIONS}
        value={draft.employmentType}
        onValueChange={(value) => {
          update('employmentType', value);
        }}
      />
      <Button type="submit" className={styles.submit}>
        <SearchIcon className={styles.icon} />
        Search jobs
      </Button>
    </form>
  );
}
