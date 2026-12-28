import { PageMessage } from '../components/feedback/PageMessage';
import { ButtonLink } from '../components/ui/ButtonLink';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

/** Shown inside the app frame when a page fails to render; hides technical details. */
export function RouteErrorPage() {
  useDocumentTitle('Something went wrong');

  return (
    <PageMessage
      title="Something went wrong"
      description="This page could not be displayed. Please try again, or return to the home page."
      action={<ButtonLink to="/">Go to the home page</ButtonLink>}
    />
  );
}
