import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { CompassIcon } from '../components/ui/icons';
import { pageTitle } from '../utils/pageTitle';

export function NotFoundPage() {
  return (
    <>
      <title>{pageTitle('Page not found')}</title>
      <EmptyState
        headingLevel="h1"
        icon={<CompassIcon />}
        title="Page not found"
        description="The page you’re looking for doesn’t exist or may have moved."
        action={<ButtonLink to="/">Go to the home page</ButtonLink>}
      />
    </>
  );
}
