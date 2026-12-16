/** Join CSS class names, skipping falsy entries (e.g. optional or conditional classes). */
export function classNames(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}
