/** Validation messages per form field; a missing entry means the field is valid. */
export type FormErrors<Field extends string> = Partial<Record<Field, string>>;

/** The string keys of a form's values, i.e. its field names. */
export type FieldName<Values> = Extract<keyof Values, string>;
