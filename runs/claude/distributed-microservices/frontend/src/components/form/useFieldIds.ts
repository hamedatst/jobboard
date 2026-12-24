import { useId } from 'react';

export interface FieldIds {
  inputId: string;
  hintId: string | undefined;
  errorId: string | undefined;
  /** Value for `aria-describedby`: the hint and the error message, when present. */
  describedBy: string | undefined;
}

/** Element ids that connect a form control with its label, hint and error message. */
export function useFieldIds(id: string | undefined, hint?: string, error?: string): FieldIds {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return { inputId, hintId, errorId, describedBy };
}
