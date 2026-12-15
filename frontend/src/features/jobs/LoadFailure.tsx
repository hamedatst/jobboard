import type { ReactNode } from 'react';
import { Button, ButtonLink } from '../../components/ui/Button';
import { PageMessage } from '../../components/ui/PageMessage';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';
import { describeRequestFailure } from './jobErrors';

interface LoadFailureProps {
  error: unknown;
  onRetry: () => void;
  /** Extra navigation, e.g. back to the job list. */
  actions?: ReactNode;
}

/** A page-level message for content that could not be loaded, with a retry button. */
export function LoadFailure({ error, onRetry, actions }: LoadFailureProps) {
  const message = describeRequestFailure(error);
  useDocumentTitle(message.title);

  return (
    <PageMessage
      eyebrow="Could not load"
      title={message.title}
      description={message.description}
      actions={
        <>
          <Button onClick={onRetry}>Try again</Button>
          {actions}
        </>
      }
    />
  );
}

/** A page-level message for a job id that does not exist. */
export function JobNotFound() {
  useDocumentTitle('Job not found');

  return (
    <PageMessage
      eyebrow="Not found"
      title="We could not find this job"
      description="The link may be wrong, or the job may no longer exist."
      actions={<ButtonLink to="/jobs">Browse jobs</ButtonLink>}
    />
  );
}
