import { use } from 'react';

import { AuthContext, type AuthContextValue } from './authContext';

/** Access to the session state; requires an enclosing `<AuthProvider>`. */
export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used within <AuthProvider>');
  }
  return value;
}
