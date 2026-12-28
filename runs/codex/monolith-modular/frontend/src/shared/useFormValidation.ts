import { type FormEvent, useLayoutEffect, useRef, useState } from 'react';

export function useFormValidation<Errors extends Record<string, string | undefined>>(
  validate: (form: HTMLFormElement) => Errors,
) {
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>();
  const [invalidSubmits, setInvalidSubmits] = useState(0);

  // Focus after React has attached the descriptions, and only on submission.
  useLayoutEffect(() => {
    if (invalidSubmits > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [invalidSubmits]);

  function check(form: HTMLFormElement) {
    const next = validate(form);
    setErrors(next);
    if (!Object.values(next).some(Boolean)) return true;
    setInvalidSubmits(count => count + 1);
    return false;
  }

  function recheck(event: FormEvent<HTMLFormElement>) {
    if (invalidSubmits > 0) setErrors(validate(event.currentTarget));
  }

  return { formRef, errors, check, recheck };
}
