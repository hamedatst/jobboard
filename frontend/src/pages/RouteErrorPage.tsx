import { Button, ButtonLink } from '../components/ui/Button';
import { PageMessage } from '../components/ui/PageMessage';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

/** Shown when rendering a route fails unexpectedly; technical details are not exposed. */
export function RouteErrorPage() {
  useDocumentTitle('Something went wrong');

  return (
    <PageMessage
      eyebrow="Unexpected error"
      title="Something went wrong"
      description="This page could not be displayed. Reload the page to try again, or return to the home page."
      actions={
        <>
          <Button
            onClick={() => {
              window.location.reload();
            }}
          >
            Reload page
          </Button>
          <ButtonLink to="/" variant="secondary">
            Go to the home page
          </ButtonLink>
        </>
      }
    />
  );
}
