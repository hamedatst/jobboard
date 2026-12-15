import { useEffect, useState, type FormEvent } from "react";
import {
  EMPLOYMENT_TYPES,
  WORK_MODES,
  type EmploymentType,
  type WorkMode,
} from "../../types/job";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { FormField } from "../ui/FormField";
import { SelectField } from "../ui/SelectField";
import styles from "./JobFilters.module.css";

export interface JobFilterValues {
  q: string;
  location: string;
  work_mode: WorkMode | "";
  employment_type: EmploymentType | "";
}

export interface JobFiltersProps {
  values: JobFilterValues;
  onApply: (next: JobFilterValues) => void;
  onReset: () => void;
  disabled?: boolean;
}

const WORK_MODE_OPTIONS = WORK_MODES.map((mode) => ({ value: mode, label: mode }));
const EMPLOYMENT_TYPE_OPTIONS = EMPLOYMENT_TYPES.map((type) => ({ value: type, label: type }));

export function JobFilters({ values, onApply, onReset, disabled = false }: JobFiltersProps) {
  const [draft, setDraft] = useState<JobFilterValues>(values);

  useEffect(() => {
    setDraft(values);
  }, [values]);

  const hasActiveFilters = Boolean(
    values.q || values.location || values.work_mode || values.employment_type
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onApply({
      q: draft.q.trim(),
      location: draft.location.trim(),
      work_mode: draft.work_mode,
      employment_type: draft.employment_type,
    });
  }

  return (
    <Card aria-label="Search and filter jobs">
      <form onSubmit={handleSubmit} className={styles.form} role="search">
        <div className={styles.fields}>
          <FormField
            id="filter-q"
            name="q"
            label="Keyword"
            placeholder="Job title or company"
            value={draft.q}
            onChange={(event) => setDraft((prev) => ({ ...prev, q: event.target.value }))}
            disabled={disabled}
          />

          <FormField
            id="filter-location"
            name="location"
            label="Location"
            placeholder="City, region, or country"
            value={draft.location}
            onChange={(event) => setDraft((prev) => ({ ...prev, location: event.target.value }))}
            disabled={disabled}
          />

          <SelectField
            id="filter-work-mode"
            name="work_mode"
            label="Work mode"
            placeholderOption="All work modes"
            options={WORK_MODE_OPTIONS}
            value={draft.work_mode}
            onChange={(event) =>
              setDraft((prev) => ({ ...prev, work_mode: event.target.value as WorkMode | "" }))
            }
            disabled={disabled}
          />

          <SelectField
            id="filter-employment-type"
            name="employment_type"
            label="Employment type"
            placeholderOption="All types"
            options={EMPLOYMENT_TYPE_OPTIONS}
            value={draft.employment_type}
            onChange={(event) =>
              setDraft((prev) => ({
                ...prev,
                employment_type: event.target.value as EmploymentType | "",
              }))
            }
            disabled={disabled}
          />
        </div>

        <div className={styles.actions}>
          <Button type="submit" disabled={disabled}>
            Search jobs
          </Button>
          {hasActiveFilters && (
            <Button variant="secondary" onClick={onReset} disabled={disabled}>
              Clear filters
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
