import { useState, type SubmitEvent } from 'react';

export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;

/** A message about the form as a whole, e.g. rejected credentials or a connection problem. */
export interface FormMessage {
  title: string;
  description: string;
}

/** What to show after a submission failed. */
export interface SubmitFailure<Field extends string> {
  formError?: FormMessage;
  fieldErrors?: FieldErrors<Field>;
}

/** Form values: one string per field (text inputs and radio groups). */
type StringFields<Values> = { [Field in keyof Values]: string };

interface UseFormOptions<Values extends StringFields<Values>> {
  initialValues: Values;
  /** Client-side validation; returns a message for each invalid field. */
  validate: (values: Values) => FieldErrors<keyof Values & string>;
  /** Submits valid values; resolves with a failure to display, or `undefined` on success. */
  submit: (values: Values) => Promise<SubmitFailure<keyof Values & string> | undefined>;
}

const UNEXPECTED_FAILURE: FormMessage = {
  title: 'Something went wrong',
  description: 'Please try again.',
};

/** Moves focus to the first control (in form order) whose field has an error. */
function focusFirstInvalidControl(form: HTMLFormElement, fields: string[], errors: object): void {
  const firstInvalid = fields.find((field) => field in errors);
  if (firstInvalid !== undefined) {
    form.querySelector<HTMLElement>(`[name="${firstInvalid}"]`)?.focus();
  }
}

/**
 * Form state with accessible validation behaviour: errors appear after the first submit
 * attempt, are then updated as the user types, and focus moves to the first invalid field.
 */
export function useForm<Values extends StringFields<Values>>({
  initialValues,
  validate,
  submit,
}: UseFormOptions<Values>) {
  type Field = keyof Values & string;

  const [values, setValues] = useState<Values>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<FormMessage | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const fields = Object.keys(initialValues);

  function setValue<F extends Field>(field: F, value: Values[F]): void {
    const nextValues: Values = { ...values, [field]: value };
    setValues(nextValues);
    if (hasAttemptedSubmit) {
      setFieldErrors(validate(nextValues));
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    const form = event.currentTarget;
    const errors = validate(values);
    setHasAttemptedSubmit(true);
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) {
      focusFirstInvalidControl(form, fields, errors);
      return;
    }

    setIsSubmitting(true);
    void submit(values)
      .catch((): SubmitFailure<Field> => ({ formError: UNEXPECTED_FAILURE }))
      .then((failure) => {
        setIsSubmitting(false);
        if (failure === undefined) {
          return;
        }
        const nextFieldErrors = failure.fieldErrors ?? {};
        setFieldErrors(nextFieldErrors);
        setFormError(failure.formError ?? null);
        focusFirstInvalidControl(form, fields, nextFieldErrors);
      });
  }

  return { values, fieldErrors, formError, isSubmitting, setValue, handleSubmit };
}
