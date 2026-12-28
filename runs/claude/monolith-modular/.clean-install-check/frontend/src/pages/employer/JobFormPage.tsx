import type { ReactNode } from 'react';

import { Container } from '../../components/layout/Container';
import { PageHeader } from '../../components/layout/PageHeader';
import { BackLink } from '../../components/navigation/BackLink';
import { EMPLOYER_JOBS_PATH } from '../../jobs/paths';
import { classNames } from '../../utils/classNames';
import pageStyles from '../Page.module.css';

interface JobFormPageProps {
  title: string;
  description: string;
  children: ReactNode;
}

/** Frame of the pages that create and edit a job. */
export function JobFormPage({ title, description, children }: JobFormPageProps) {
  return (
    <Container className={classNames(pageStyles.page, pageStyles.narrow)}>
      <PageHeader
        title={title}
        description={description}
        before={<BackLink to={EMPLOYER_JOBS_PATH}>Back to my jobs</BackLink>}
      />
      {children}
    </Container>
  );
}
