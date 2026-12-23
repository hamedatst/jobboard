import { ButtonLink } from '../../components/ui/ButtonLink';
import { EmptyState } from '../../components/ui/EmptyState';
import { CompassIcon } from '../../components/ui/icons';
import { pageTitle } from '../../utils/pageTitle';

/** Shown for unknown jobs and for closed jobs viewed by anyone but their employer. */
export function JobUnavailable() {
  return (
    <>
      <title>{pageTitle('Job not available')}</title>
      <EmptyState
        headingLevel="h1"
        icon={<CompassIcon />}
        title="This job isn’t available"
        description="It may have been closed by the employer, or the link may be incorrect."
        action={<ButtonLink to="/">Browse jobs</ButtonLink>}
      />
    </>
  );
}
