import { useFormErrors } from "../useFormErrors";
import LongTextField from "../LongTextField";
import { useEffect, useRef, type FormEvent } from "react";
import {
  employmentTypes,
  textFields,
  validateJob,
  workModes,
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
  const { errors, hasErrors, clearField } = useFormErrors();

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
    if (hasErrors(form, validateJob(fields))) return;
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
    <div className="editor">
      <div className="jobs-heading">
        <div>
          <h1 tabIndex={-1} ref={heading}>
            {job ? "Edit job" : "Post a job"}
          </h1>
          <p>
            All fields are required.{" "}
            {job?.status === "Closed"
              ? "This posting will stay closed."
              : "Candidates will see these details on the job page."}
          </p>
        </div>
      </div>
      <form
        className="job-card job-form"
        onSubmit={submit}
        onChange={clearField}
        noValidate
        aria-busy={busy}
      >
        <fieldset disabled={busy}>
          {(["title", "company_name", "location"] as const).map((name) => (
            <div className="field" key={name}>
              <label htmlFor={name}>{textFields[name].label}</label>
              <input {...inputProps(name)} type="text" aria-describedby={name + "-help"} />
              <span id={name + "-help"} role={errors[name] ? "alert" : undefined}>
                {errors[name] ?? textFields[name].min + "–" + textFields[name].max + " characters"}
              </span>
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
          <LongTextField
            name="description"
            label="Job description"
            hint="30–5,000 characters"
            max={textFields.description.max}
            initial={job?.description}
            error={errors.description}
            rows={8}
          />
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
    </div>
  );
}
