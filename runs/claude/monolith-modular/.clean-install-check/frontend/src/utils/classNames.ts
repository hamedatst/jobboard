type ClassValue = string | false | null | undefined;

/** Joins the truthy class names, e.g. `classNames('a', isActive && 'b')`. */
export function classNames(...values: ClassValue[]): string {
  return values.filter(Boolean).join(' ');
}
