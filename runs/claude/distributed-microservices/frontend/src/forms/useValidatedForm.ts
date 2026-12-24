import { type SubmitEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import type { FieldErrors } from './fieldErrors';
import { type SubmissionErrors, submissionErrors } from './submissionErrors';

interface ValidatedFormOptions<Values, Field extends string> {
  initialValues: Values;
  /** Fields in visual order; focus moves to the first invalid one. */
  fields: readonly Field[];
  validate: (values: Values) => FieldErrors<Field>;
  /** Messages for fields the server rejects with HTTP 422. */
  serverFieldMessages: Record<Field, string>;
  /** Performs the submission; a rejection is shown as form or field errors. */
  onSubmit: (values: Values) => Promise<unknown>;
}

/**
 * State and behaviour shared by forms: client-side validation on submit (and live after the
 * first attempt), focus on the first invalid field, a pending state, and server errors.
 */
export function useValidatedForm<Values extends object, Field extends string>({
  initialValues,
  fields,
  validate,
  serverFieldMessages,
  onSubmit,
}: ValidatedFormOptions<Values, Field>) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<FieldErrors<Field>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [wasSubmitted, setWasSubmitted] = useState(false);
  const elements = useRef<Partial<Record<Field, HTMLElement | null>>>({});

  function setValue<Key extends keyof Values>(key: Key, value: Values[Key]) {
    const next = { ...values, [key]: value };
    setValues(next);
    if (wasSubmitted) {
      setErrors(validate(next));
    }
  }

  /** Ref callback connecting a field's focusable element. */
  function fieldRef(field: Field) {
    return (element: HTMLElement | null) => {
      elements.current[field] = element;
    };
  }

  /** Renders the errors first so the focused field already announces its message. */
  function showErrors({ formError: message, fieldErrors }: SubmissionErrors<Field>) {
    flushSync(() => {
      setErrors(fieldErrors);
      setFormError(message);
    });
    const firstInvalid = fields.find((field) => fieldErrors[field] !== undefined);
    if (firstInvalid !== undefined) {
      elements.current[firstInvalid]?.focus();
    }
  }

  async function submit() {
    setWasSubmitted(true);
    const clientErrors = validate(values);
    showErrors({ formError: null, fieldErrors: clientErrors });
    if (Object.keys(clientErrors).length > 0) {
      return;
    }
    setIsSubmitting(true);
    try {
      await onSubmit(values);
    } catch (error) {
      showErrors(submissionErrors(error, serverFieldMessages));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSubmitting) {
      void submit();
    }
  }

  return { values, setValue, errors, formError, isSubmitting, fieldRef, handleSubmit };
}
