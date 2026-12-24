import { HOME_PATH } from '../app/paths';
import { ButtonLink } from '../components/ui/ButtonLink';
import { PageMessage } from '../components/ui/PageMessage';
import { CompassIcon } from '../components/ui/icons';

export function NotFoundPage() {
  return (
    <PageMessage
      documentTitle="Page not found"
      icon={<CompassIcon />}
      title="Page not found"
      description="The page you’re looking for doesn’t exist or may have moved."
      action={<ButtonLink to={HOME_PATH}>Go to the home page</ButtonLink>}
    />
  );
}
