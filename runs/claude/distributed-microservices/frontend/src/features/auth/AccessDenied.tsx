import { HOME_PATH } from '../../app/paths';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { PageMessage } from '../../components/ui/PageMessage';
import { AlertTriangleIcon } from '../../components/ui/icons';
import type { Role } from '../../types/auth';

interface AccessDeniedProps {
  allowedRoles: readonly Role[];
  role: Role;
}

/** Shown instead of a page the signed-in user's role may not use (HTTP 403 equivalent). */
export function AccessDenied({ allowedRoles, role }: AccessDeniedProps) {
  const allowed = allowedRoles.map((allowedRole) => allowedRole.toLowerCase()).join(' or ');
  return (
    <PageMessage
      documentTitle="Access denied"
      icon={<AlertTriangleIcon />}
      title="This page isn’t available to your account"
      description={`It is only available to ${allowed} accounts, and you’re signed in with a ${role.toLowerCase()} account.`}
      action={<ButtonLink to={HOME_PATH}>Go to the home page</ButtonLink>}
    />
  );
}
