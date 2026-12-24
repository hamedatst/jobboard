import { useState, type SubmitEvent } from 'react';
import { flushSync } from 'react-dom';

import { ApiError, errorMessage } from '../api/client';
import type { FieldName, FormErrors } from '../types/forms';

interface UseFormOptions<Values extends object> {
  initialValues: Values;
  /** Client-side checks run before submitting and when an invalid field changes. */
  validate: (values: Values) => FormErrors<FieldName<Values>>;
  /** Sends valid values; rejects with an `ApiError` when the server refuses them. */
  onSubmit: (values: Values) => Promise<void>;
  /** Maps a refused request to field errors (e.g. a duplicate email address). */
  fieldErrorsFromApi?: (error: ApiError) => FormErrors<FieldName<Values>> | undefined;
}

const FOCUSABLE_CONTROL = 'input, select, textarea, button';
/** Invalid controls, and groups of controls (see ChoiceGroup) with an error. */
const INVALID = '[aria-invalid="true"], [data-invalid="true"]';

function hasErrors(errors: FormErrors<string>): boolean {
  return Object.values(errors).some(Boolean);
}

/**
 * Moves focus to the first invalid control of `form`, or to the first control
 * inside the first invalid group (e.g. radio buttons).
 */
function focusFirstInvalidControl(form: HTMLFormElement) {
  const invalid = form.querySelector<HTMLElement>(INVALID);
  const control = invalid?.matches(FOCUSABLE_CONTROL)
    ? invalid
    : invalid?.querySelector<HTMLElement>(FOCUSABLE_CONTROL);
  control?.focus();
}

/**
 * State and submission logic shared by forms: field values, field and
 * form-level errors and the submitting flag. After a failed submission, focus
 * moves to the first invalid field or to the form-level error message (an
 * element with `role="alert"` inside the form), so that it is announced.
 */
export function useForm<Values extends object>({
  initialValues,
  validate,
  onSubmit,
  fieldErrorsFromApi,
}: UseFormOptions<Values>) {
  type Field = FieldName<Values>;

  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FormErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitCount, setSubmitCount] = useState(0);

  function setValue<F extends Field>(field: F, value: Values[F]) {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    // Re-check a field with an error as it is corrected.
    if (errors[field]) {
      setErrors((current) => ({ ...current, [field]: validate(nextValues)[field] }));
    }
  }

  /** Field errors for a refused request, limited to the fields of this form. */
  function fieldErrorsFrom(error: ApiError): FormErrors<Field> {
    const mapped = fieldErrorsFromApi?.(error);
    if (mapped) {
      return mapped;
    }
    const isField = (name: string): name is Field => Object.hasOwn(initialValues, name);
    const fieldErrors: FormErrors<Field> = {};
    for (const [name, message] of Object.entries(error.fieldErrors)) {
      if (message && isField(name)) {
        fieldErrors[name] = message;
      }
    }
    return fieldErrors;
  }

  function showFieldErrors(form: HTMLFormElement, nextErrors: FormErrors<Field>) {
    flushSync(() => {
      setErrors(nextErrors);
    });
    focusFirstInvalidControl(form);
  }

  function showFormError(form: HTMLFormElement, message: string) {
    flushSync(() => {
      setFormError(message);
    });
    form.querySelector<HTMLElement>('[role="alert"]')?.focus();
  }

  async function submit(form: HTMLFormElement) {
    setSubmitCount((count) => count + 1);
    setFormError(null);

    const validationErrors = validate(values);
    if (hasErrors(validationErrors)) {
      showFieldErrors(form, validationErrors);
      return;
    }
    setErrors({});
    setIsSubmitting(true);
    try {
      await onSubmit(values);
    } catch (error) {
      const fieldErrors = error instanceof ApiError ? fieldErrorsFrom(error) : {};
      if (hasErrors(fieldErrors)) {
        showFieldErrors(form, fieldErrors);
      } else {
        showFormError(form, errorMessage(error));
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSubmitting) {
      void submit(event.currentTarget);
    }
  }

  return {
    values,
    errors,
    formError,
    isSubmitting,
    /** Number of submission attempts, including ones stopped by validation. */
    submitCount,
    setValue,
    handleSubmit,
  };
}
