import { Button, ButtonLink } from '../components/ui/Button';
import { PageMessage } from '../components/ui/PageMessage';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

interface RouteErrorPageProps {
  /**
   * True when the page layout itself failed, so the message is rendered without the header,
   * footer, and main landmark of the layout and provides its own `<main>`.
   */
  standalone?: boolean;
}

/** Shown when rendering a route fails unexpectedly; technical details are not exposed. */
export function RouteErrorPage({ standalone = false }: RouteErrorPageProps) {
  useDocumentTitle('Something went wrong');

  const message = (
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
  return standalone ? <main>{message}</main> : message;
}
