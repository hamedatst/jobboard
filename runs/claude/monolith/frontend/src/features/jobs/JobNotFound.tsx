import { ButtonLink } from '../../components/ui/Button';
import { PageMessage } from '../../components/ui/PageMessage';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

/** A page-level message for a job id that does not exist (or a closed job of someone else). */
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
