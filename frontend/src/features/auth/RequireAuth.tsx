import { Navigate, Outlet, useLocation } from 'react-router';
import { PageLoading } from '../../components/feedback/PageLoading';
import { Button, ButtonLink } from '../../components/ui/Button';
import { PageMessage } from '../../components/ui/PageMessage';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { pathOf, type LoginPageState } from './navigationState';
import { useAuth } from './useAuth';

function SessionCheckFailed({ onRetry }: { onRetry: () => void }) {
  useDocumentTitle('Could not confirm your login');

  return (
    <PageMessage
      eyebrow="Connection problem"
      title="We could not confirm your login"
      description="JobBoard could not be reached to check your session. Check your connection and try again, or log in again."
      actions={
        <>
          <Button onClick={onRetry}>Try again</Button>
          <ButtonLink to="/login" variant="secondary">
            Go to login
          </ButtonLink>
        </>
      }
    />
  );
}

/**
 * Layout route for pages that require a logged-in user. Visitors without a valid session are
 * sent to the login page, which returns them here afterwards.
 *
 * This only shapes the user interface; the API enforces authentication and permissions itself.
 */
export function RequireAuth() {
  const { state, retrySessionCheck } = useAuth();
  const location = useLocation();

  switch (state.status) {
    case 'restoring':
      return <PageLoading title="Checking your login" label="Checking your login…" />;
    case 'unverified':
      return <SessionCheckFailed onRetry={retrySessionCheck} />;
    case 'anonymous': {
      const loginState: LoginPageState = { from: pathOf(location) };
      if (state.endReason !== null) {
        loginState.notice = state.endReason;
      }
      return <Navigate to="/login" replace state={loginState} />;
    }
    case 'authenticated':
      return <Outlet />;
  }
}
