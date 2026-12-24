/**
 * Minimal runtime checks for JSON received from the API, so that response data
 * is typed by verification instead of by unchecked casts.
 */

export type JsonObject = Readonly<Record<string, unknown>>;

export class DecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DecodeError';
  }
}

export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asObject(value: unknown): JsonObject {
  if (!isJsonObject(value)) {
    throw new DecodeError('Expected a JSON object.');
  }
  return value;
}

export function readString(object: JsonObject, key: string): string {
  const value = object[key];
  if (typeof value !== 'string') {
    throw new DecodeError(`Expected "${key}" to be a string.`);
  }
  return value;
}

/** A string that may be `null` (or absent, which the API treats alike). */
export function readNullableString(object: JsonObject, key: string): string | null {
  const value = object[key];
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new DecodeError(`Expected "${key}" to be a string or null.`);
  }
  return value;
}

export function readNumber(object: JsonObject, key: string): number {
  const value = object[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new DecodeError(`Expected "${key}" to be a number.`);
  }
  return value;
}

export function readOneOf<T extends string>(
  object: JsonObject,
  key: string,
  allowed: readonly T[],
): T {
  const value = readString(object, key);
  const match = allowed.find((candidate) => candidate === value);
  if (match === undefined) {
    throw new DecodeError(`Unexpected value for "${key}".`);
  }
  return match;
}
