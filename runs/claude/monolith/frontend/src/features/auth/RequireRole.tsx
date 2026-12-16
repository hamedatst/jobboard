import { Outlet } from 'react-router';
import { ButtonLink } from '../../components/ui/Button';
import { PageMessage } from '../../components/ui/PageMessage';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import type { UserRole } from '../../types/auth';
import { useAuth } from './useAuth';

const AUDIENCES: Record<UserRole, string> = { Candidate: 'candidates', Employer: 'employers' };

function WrongRole({ role }: { role: UserRole }) {
  useDocumentTitle('Page not available');
  const audience = AUDIENCES[role];

  return (
    <PageMessage
      eyebrow="Not available"
      title={`This page is for ${audience}`}
      description={`Your account type does not give access to this page. It is available to ${audience} only.`}
      actions={<ButtonLink to="/jobs">Browse jobs</ButtonLink>}
    />
  );
}

/**
 * Layout route (inside `RequireAuth`) for pages meant for one account type. Other users see
 * an explanation instead. The API enforces the same rule (HTTP 403).
 */
export function RequireRole({ allowedRole }: { allowedRole: UserRole }) {
  const { state } = useAuth();
  if (state.status === 'authenticated' && state.user.role !== allowedRole) {
    return <WrongRole role={allowedRole} />;
  }
  return <Outlet />;
}
