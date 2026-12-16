import { createContext } from "react";
import type {
  AuthSessionStatus,
  LoginPayload,
  RegisterPayload,
  User,
} from "../types/auth";

export interface AuthContextValue {
  status: AuthSessionStatus;
  user: User | null;
  accessToken: string | null;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  register: (payload: RegisterPayload) => Promise<User>;
  login: (payload: LoginPayload) => Promise<User>;
  refreshCurrentUser: () => Promise<User | null>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
