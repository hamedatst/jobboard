import { useId } from 'react';

export interface FieldIds {
  control: string;
  hint: string;
  error: string;
}

/** Accessibility attributes that connect a control to its hint and error. */
export interface FieldControlProps {
  id: string;
  'aria-invalid': true | undefined;
  'aria-describedby': string | undefined;
}

/**
 * Ids of a form field and the attributes of its control: the control is
 * described by its hint and its error message, when they are shown.
 */
export function useField(hint: string | undefined, error: string | undefined) {
  const id = useId();
  const ids: FieldIds = { control: id, hint: `${id}-hint`, error: `${id}-error` };
  const describedBy = [hint && ids.hint, error && ids.error].filter(Boolean).join(' ');
  const controlProps: FieldControlProps = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
  };
  return { ids, controlProps };
}
