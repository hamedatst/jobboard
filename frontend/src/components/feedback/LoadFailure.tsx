import type { MouseEvent, ReactNode, Ref } from 'react';
import type { FormMessage } from '../../hooks/useForm';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { describeRequestFailure } from '../../lib/requestErrors';
import { Button } from '../ui/Button';
import { XCircleIcon } from '../ui/icons';
import { PageMessage } from '../ui/PageMessage';
import { StatePanel } from '../ui/StatePanel';

interface LoadFailureProps {
  error: unknown;
  onRetry: () => void;
  /** Extra navigation next to "Try again", e.g. back to the job list. */
  actions?: ReactNode;
  /** Context-specific wording; defaults to the generic request failure messages. */
  describe?: (error: unknown) => FormMessage;
}

/**
 * The retry button disappears while the request runs again; focus moves to the main content
 * so that keyboard users do not lose their place.
 */
function retryFromMain(event: MouseEvent<HTMLButtonElement>, onRetry: () => void): void {
  event.currentTarget.closest('main')?.focus();
  onRetry();
}

/**
 * The whole page could not be loaded (e.g. a job that failed to load). Renders the page's only
 * `h1` and names the problem in the document title.
 */
export function PageLoadFailure({
  error,
  onRetry,
  actions,
  describe = describeRequestFailure,
}: LoadFailureProps) {
  const message = describe(error);
  useDocumentTitle(message.title);

  return (
    <PageMessage
      eyebrow="Could not load"
      title={message.title}
      description={message.description}
      actions={
        <>
          <Button
            onClick={(event) => {
              retryFromMain(event, onRetry);
            }}
          >
            Try again
          </Button>
          {actions}
        </>
      }
    />
  );
}

interface SectionLoadFailureProps extends LoadFailureProps {
  headingLevel?: 2 | 3;
  /** Receives the heading, e.g. to move focus to it after a retry that failed again. */
  headingRef?: Ref<HTMLHeadingElement>;
}

/**
 * Part of a page could not be loaded (e.g. the results below the search form). The page keeps
 * its title and heading; the failure is announced and offers a retry. The page decides where
 * focus goes after a retry (`onRetry`), typically to the heading of the reloaded content.
 */
export function SectionLoadFailure({
  error,
  onRetry,
  actions,
  describe = describeRequestFailure,
  headingLevel = 2,
  headingRef,
}: SectionLoadFailureProps) {
  const message = describe(error);

  return (
    <StatePanel
      tone="danger"
      role="alert"
      icon={<XCircleIcon />}
      title={message.title}
      headingLevel={headingLevel}
      headingRef={headingRef}
      description={<p>{message.description}</p>}
      actions={
        <>
          <Button onClick={onRetry}>Try again</Button>
          {actions}
        </>
      }
    />
  );
}
