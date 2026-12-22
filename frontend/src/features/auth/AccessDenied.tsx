import { ButtonLink } from '../../components/ui/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState';
import { AlertTriangleIcon } from '../../components/ui/icons';
import type { Role } from '../../types/auth';
import { pageTitle } from '../../utils/pageTitle';

interface AccessDeniedProps {
  allowedRoles: readonly Role[];
  role: Role;
}

/** Shown instead of a page the signed-in user's role may not use (HTTP 403 equivalent). */
export function AccessDenied({ allowedRoles, role }: AccessDeniedProps) {
  const allowed = allowedRoles.map((allowedRole) => allowedRole.toLowerCase()).join(' or ');
  return (
    <>
      <title>{pageTitle('Access denied')}</title>
      <EmptyState
        headingLevel="h1"
        icon={<AlertTriangleIcon />}
        title="This page isn’t available to your account"
        description={`It is only available to ${allowed} accounts, and you’re signed in with a ${role.toLowerCase()} account.`}
        action={<ButtonLink to="/">Go to the home page</ButtonLink>}
      />
    </>
  );
}
