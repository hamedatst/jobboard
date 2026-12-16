import { useContext } from 'react';
import { AuthContext, type AuthContextValue } from './authContext';

/** Access to the authentication state and actions. Must be used inside `AuthProvider`. */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
