import { EMPLOYER_JOBS_PATH } from '../../app/paths';
import { ButtonLink } from '../../components/ui/ButtonLink';
import { PageMessage } from '../../components/ui/PageMessage';
import { AlertTriangleIcon } from '../../components/ui/icons';

interface NotYourJobProps {
  title: string;
  description: string;
}

/** Shown to an employer who opens a management page of another employer's job. */
export function NotYourJob({ title, description }: NotYourJobProps) {
  return (
    <PageMessage
      documentTitle="Access denied"
      icon={<AlertTriangleIcon />}
      title={title}
      description={description}
      action={<ButtonLink to={EMPLOYER_JOBS_PATH}>Go to my jobs</ButtonLink>}
    />
  );
}
