/** Whether `value` is one of the allowed string `options` (e.g. a status from untrusted input). */
export function isOneOf<T extends string>(options: readonly T[], value: unknown): value is T {
  return options.includes(value as T);
}
