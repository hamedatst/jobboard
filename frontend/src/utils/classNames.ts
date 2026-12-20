/** Joins the truthy class names, e.g. `cx(styles.button, isActive && styles.active)`. */
export function cx(...classNames: (string | false | null | undefined)[]): string {
  return classNames.filter(Boolean).join(' ');
}
