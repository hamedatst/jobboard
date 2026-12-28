export type UserRole = "Candidate" | "Employer";

export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  created_at?: string;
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

export interface LoginResponse {
  access_token: string;
  token_type?: string;
  user?: AuthUser;
}
