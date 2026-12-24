import { PageMessage } from '../components/feedback/PageMessage';
import { ButtonLink } from '../components/ui/ButtonLink';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page not found');

  return (
    <PageMessage
      title="Page not found"
      description="The page you are looking for does not exist or may have been moved."
      action={<ButtonLink to="/">Go to the home page</ButtonLink>}
    />
  );
}
