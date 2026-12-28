import { PageMessage } from '../components/feedback/PageMessage';
import { ButtonLink } from '../components/ui/ButtonLink';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import type { Role } from '../types/user';

interface AccessDeniedPageProps {
  /** Roles that may open the requested page. */
  allowedRoles: readonly Role[];
  /** Role of the signed-in account. */
  currentRole: Role;
}

/** Shown instead of a page that the signed-in account's role may not open. */
export function AccessDeniedPage({ allowedRoles, currentRole }: AccessDeniedPageProps) {
  useDocumentTitle('Access denied');

  return (
    <PageMessage
      title="Access denied"
      description={`This page is only available to ${allowedRoles.join(' and ')} accounts. You are logged in with a ${currentRole} account.`}
      action={<ButtonLink to="/">Go to the home page</ButtonLink>}
    />
  );
}
