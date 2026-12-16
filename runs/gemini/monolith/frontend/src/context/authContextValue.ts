import { createContext } from "react";
import type { AuthStatus, LoginRequest, User } from "../types/auth";

export interface AuthContextValue {
  status: AuthStatus;
  user: User | null;
  token: string | null;
  login: (credentials: LoginRequest) => Promise<User>;
  logout: () => void;
  refreshUser: () => Promise<User | null>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
