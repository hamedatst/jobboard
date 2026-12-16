export type UserRole = "Candidate" | "Employer";

export interface User {
  id: number;
  email: string;
  role: UserRole;
  created_at: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  role: UserRole;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user: User;
}

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";
