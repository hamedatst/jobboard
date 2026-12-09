import { BriefcaseBusiness, MapPin, Search } from "lucide-react";
import type { FormEvent } from "react";
import { employmentTypes, pageLink, searchParams, workModes } from "./model";

export default function SearchForm({
  filters,
  reload,
}: {
  filters: URLSearchParams;
  reload: () => void;
}) {
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = searchParams(new FormData(event.currentTarget));
    const target = pageLink("#/jobs", values, 1);
    if (window.location.hash === target) reload();
    else window.location.hash = target;
  }

  return (
    <form className="search-panel container" onSubmit={search} role="search" aria-label="Jobs">
      <div className="field">
        <label htmlFor="query">Job title or company</label>
        <div className="icon-field">
          <BriefcaseBusiness aria-hidden="true" size={19} />
          <input
            id="query"
            name="q"
            type="search"
            placeholder="Title or company"
            defaultValue={filters.get("q") ?? ""}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="location">Location</label>
        <div className="icon-field">
          <MapPin aria-hidden="true" size={19} />
          <input
            id="location"
            name="location"
            type="search"
            placeholder="City or region"
            defaultValue={filters.get("location") ?? ""}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="work_mode">Work mode</label>
        <select id="work_mode" name="work_mode" defaultValue={filters.get("work_mode") ?? ""}>
          <option value="">Any mode</option>
          {workModes.map((mode) => (
            <option key={mode}>{mode}</option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="employment_type">Employment type</label>
        <select
          id="employment_type"
          name="employment_type"
          defaultValue={filters.get("employment_type") ?? ""}
        >
          <option value="">Any type</option>
          {employmentTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
        </select>
      </div>
      <button type="submit">
        <Search size={20} aria-hidden="true" />
        Search
      </button>
    </form>
  );
}
