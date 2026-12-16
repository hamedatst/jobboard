/** Registered account roles supported by the SRS. */
export type UserRole = "Candidate" | "Employer";

/** Public user resource returned by /api/auth/register, /api/auth/login, and /api/auth/me. */
export interface User {
  id: number;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  role: UserRole;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export type AuthSessionStatus = "loading" | "authenticated" | "unauthenticated";
