import { ButtonLink } from '../components/ui/Button';
import { PageMessage } from '../components/ui/PageMessage';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page not found');

  return (
    <PageMessage
      eyebrow="Error 404"
      title="Page not found"
      description="The page you are looking for does not exist or may have been moved."
      actions={<ButtonLink to="/">Go to the home page</ButtonLink>}
    />
  );
}
