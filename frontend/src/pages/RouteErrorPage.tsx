import { ButtonLink } from '../components/ui/ButtonLink';
import { EmptyState } from '../components/ui/EmptyState';
import { AlertTriangleIcon } from '../components/ui/icons';
import { pageTitle } from '../utils/pageTitle';

/** Rendered inside the layout when a page fails unexpectedly; no technical details are shown. */
export function RouteErrorPage() {
  return (
    <>
      <title>{pageTitle('Something went wrong')}</title>
      <EmptyState
        headingLevel="h1"
        icon={<AlertTriangleIcon />}
        title="Something went wrong"
        description="This page couldn’t be displayed. Please try again in a moment."
        action={<ButtonLink to="/">Go to the home page</ButtonLink>}
      />
    </>
  );
}
