import { useState } from "react";

type Props = {
  name: string;
  label: string;
  hint: string;
  max: number;
  initial?: string;
  error?: string;
  readOnly?: boolean;
  rows?: number;
};

export default function LongTextField({
  name,
  label,
  hint,
  max,
  initial = "",
  error,
  readOnly,
  rows = 6,
}: Props) {
  const [value, setValue] = useState(initial);
  const count = Array.from(value.trim()).length;
  return (
    <div className="field description-field">
      <label htmlFor={name}>{label}</label>
      <textarea
        id={name}
        name={name}
        rows={rows}
        required
        readOnly={readOnly}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-invalid={!!error || count > max}
        aria-describedby={name + "-help " + name + "-count"}
      />
      <div className="field-help">
        <span id={name + "-help"} role={error ? "alert" : undefined}>
          {error ?? hint}
        </span>
        <span id={name + "-count"} className={count > max ? "over-limit" : undefined}>
          {count} / {max}
          <span className="sr-only"> characters</span>
          {count > max && " (over limit)"}
        </span>
      </div>
    </div>
  );
}
