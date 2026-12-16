/** Account roles, exactly as exchanged with the API. */
export type UserRole = 'Candidate' | 'Employer';

/** The user object returned by `POST /api/auth/register` and `GET /api/auth/me`. */
export interface User {
  id: number;
  email: string;
  role: UserRole;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface Registration extends Credentials {
  role: UserRole;
}

/** An access token issued by `POST /api/auth/login`. */
export interface AccessToken {
  accessToken: string;
  /** Lifetime of the token in seconds, counted from when it was issued. */
  expiresInSeconds: number;
}
