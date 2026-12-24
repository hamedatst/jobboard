/** Validation messages keyed by field name; absent fields are valid. */
export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;
