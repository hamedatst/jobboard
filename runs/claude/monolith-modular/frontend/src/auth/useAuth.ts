import { use } from 'react';

import { AuthContext, type AuthContextValue } from './AuthContext';

/** Authentication state and actions; must be used below `AuthProvider`. */
export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (value === null) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return value;
}
