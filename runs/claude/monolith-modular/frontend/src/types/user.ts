/** Account roles; every registered account has exactly one. */
export const ROLES = ['Candidate', 'Employer'] as const;

export type Role = (typeof ROLES)[number];

/** A registered account as returned by the API (no credentials). */
export interface User {
  id: number;
  email: string;
  role: Role;
  /** ISO 8601 timestamp with time zone. */
  createdAt: string;
}
