import { useEffect, useRef, useState, type FormEvent } from "react";

// Move focus after React has attached the error description to the field.
export function useFormErrors() {
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const pendingFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    pendingFocus.current?.focus();
    pendingFocus.current = null;
  }, [errors]);

  function hasErrors(form: HTMLFormElement, invalid: typeof errors) {
    setErrors(invalid);
    const first = Array.from(form.elements).find(
      (element) => element instanceof HTMLElement && !!invalid[element.getAttribute("name") ?? ""],
    );
    if (first instanceof HTMLElement) pendingFocus.current = first;
    return Object.keys(invalid).length > 0;
  }

  function clearField(event: FormEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const name = target.getAttribute("name");
    if (name && errors[name]) setErrors((previous) => ({ ...previous, [name]: undefined }));
  }

  return { errors, hasErrors, clearField };
}
