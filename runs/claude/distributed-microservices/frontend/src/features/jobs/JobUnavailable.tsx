import { HOME_PATH } from '../../app/paths';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { PageMessage } from '../../components/ui/PageMessage';
import { CompassIcon } from '../../components/ui/icons';

/** Shown for unknown jobs and for closed jobs viewed by anyone but their employer. */
export function JobUnavailable() {
  return (
    <PageMessage
      documentTitle="Job not available"
      icon={<CompassIcon />}
      title="This job isn’t available"
      description="It may have been closed by the employer, or the link may be incorrect."
      action={<ButtonLink to={HOME_PATH}>Browse jobs</ButtonLink>}
    />
  );
}
