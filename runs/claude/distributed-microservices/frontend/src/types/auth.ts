/** Account types exchanged with `/api/auth` (see the README section "Accounts and access"). */
export const ROLES = ['Candidate', 'Employer'] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: number;
  email: string;
  role: Role;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface Registration extends Credentials {
  role: Role;
}

/** Result of a successful login. */
export interface LoginResult {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  user: User;
}

/** The signed-in state kept by the frontend. */
export interface Session {
  accessToken: string;
  /** Expiry as epoch milliseconds, computed from `expires_in` on the client clock. */
  expiresAt: number;
  user: User;
}
