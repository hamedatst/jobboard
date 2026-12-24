import { HOME_PATH } from '../app/paths';
import { Button } from '../components/ui/Button';
import { ButtonLink } from '../components/ui/ButtonLink';
import { PageMessage } from '../components/ui/PageMessage';
import { AlertTriangleIcon } from '../components/ui/icons';

/** Rendered inside the layout when a page fails unexpectedly; no technical details are shown. */
export function RouteErrorPage() {
  return (
    <PageMessage
      documentTitle="Something went wrong"
      icon={<AlertTriangleIcon />}
      title="Something went wrong"
      description="This page couldn’t be displayed. Reload it to try again, or go back to the home page."
      action={
        <>
          <Button
            onClick={() => {
              window.location.reload();
            }}
          >
            Reload page
          </Button>
          <ButtonLink to={HOME_PATH} variant="secondary">
            Go to the home page
          </ButtonLink>
        </>
      }
    />
  );
}
