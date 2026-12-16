import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/ui/Button';
import { SearchIcon } from '../../components/ui/icons';
import { TextField } from '../../components/ui/TextField';
import { EMPTY_SEARCH, jobSearchToParams } from './jobSearchParams';
import styles from './QuickSearchForm.module.css';

/** Search text and location; submitting opens the job listings with that search. */
export function QuickSearchForm() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState('');

  function handleSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    const params = jobSearchToParams({ ...EMPTY_SEARCH, query, location });
    const search = params.toString();
    void navigate({ pathname: '/jobs', search: search ? `?${search}` : '' });
  }

  return (
    <form
      role="search"
      aria-label="Quick job search"
      className={styles.form}
      onSubmit={handleSubmit}
    >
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
      <Button type="submit" icon={<SearchIcon />} className={styles.submit}>
        Search jobs
      </Button>
    </form>
  );
}
