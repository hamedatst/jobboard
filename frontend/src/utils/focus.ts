export interface FieldValidationCheck {
  id: string;
  error: string | null;
}

/**
 * Move keyboard focus to the first invalid form control and return true if any
 * field failed validation.
 */
export function focusFirstInvalidField(checks: readonly FieldValidationCheck[]): boolean {
  const firstInvalid = checks.find((item) => item.error !== null);
  if (!firstInvalid) {
    return false;
  }

  const element = document.getElementById(firstInvalid.id);
  if (element instanceof HTMLElement) {
    element.focus();
  }
  return true;
}
