import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  employmentTypes,
  textFields,
  validateJob,
  workModes,
  type FieldErrors,
  type Fields,
  type Job,
} from "./model";

type Props = {
  job?: Job;
  busy: boolean;
  error: string;
  onSave: (fields: Fields) => void;
  onCancel: () => void;
};

export default function JobForm({ job, busy, error, onSave, onCancel }: Props) {
  const [errors, setErrors] = useState<FieldErrors>({});

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (name: keyof Fields) => String(data.get(name) ?? "").trim();
    const fields: Fields = {
      title: value("title"),
      company_name: value("company_name"),
      location: value("location"),
      description: value("description"),
      work_mode: value("work_mode") as Fields["work_mode"],
      employment_type: value("employment_type") as Fields["employment_type"],
    };
    const invalid = validateJob(fields);
    setErrors(invalid);
    if (Object.keys(invalid).length) {
      const selector = Object.keys(invalid)
        .map((key) => "#" + key)
        .join(",");
      form.querySelector<HTMLElement>(selector)?.focus();
      return;
    }
    onSave(fields);
  }

  function inputProps(name: keyof Fields) {
    return {
      id: name,
      name,
      required: true,
      defaultValue: job?.[name] ?? "",
      "aria-invalid": !!errors[name],
      "aria-describedby": errors[name] ? name + "-error" : undefined,
    };
  }

  function fieldError(name: keyof Fields) {
    if (errors[name])
      return (
        <span id={name + "-error"} role="alert">
          {errors[name]}
        </span>
      );
  }

  return (
    <>
      <h1 tabIndex={-1} ref={heading}>
        {job ? "Edit job" : "Post a job"}
      </h1>
      <form className="job-card job-form" onSubmit={submit} noValidate aria-busy={busy}>
        <fieldset disabled={busy}>
          {(["title", "company_name", "location"] as const).map((name) => (
            <div className="field" key={name}>
              <label htmlFor={name}>{textFields[name].label}</label>
              <input {...inputProps(name)} type="text" />
              {fieldError(name)}
            </div>
          ))}
          <div className="field">
            <label htmlFor="work_mode">Work mode</label>
            <select {...inputProps("work_mode")}>
              <option value="">Select a mode</option>
              {workModes.map((mode) => (
                <option key={mode}>{mode}</option>
              ))}
            </select>
            {fieldError("work_mode")}
          </div>
          <div className="field">
            <label htmlFor="employment_type">Employment type</label>
            <select {...inputProps("employment_type")}>
              <option value="">Select a type</option>
              {employmentTypes.map((type) => (
                <option key={type}>{type}</option>
              ))}
            </select>
            {fieldError("employment_type")}
          </div>
          <div className="field description-field">
            <label htmlFor="description">Job description</label>
            <textarea
              {...inputProps("description")}
              rows={8}
              aria-describedby={errors.description ? "description-error" : "description-hint"}
            />
            {errors.description ? (
              fieldError("description")
            ) : (
              <span id="description-hint">30–5,000 characters</span>
            )}
          </div>
        </fieldset>
        {error && <div role="alert">{error}</div>}
        <div className="job-actions">
          <button type="submit" disabled={busy}>
            {busy ? "Saving…" : job ? "Save changes" : "Publish job"}
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </>
  );
}
