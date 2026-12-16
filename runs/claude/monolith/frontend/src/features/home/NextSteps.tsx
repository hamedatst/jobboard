import { useId, type ReactNode } from 'react';
import { ButtonLink } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import {
  BriefcaseIcon,
  FileTextIcon,
  PlusIcon,
  SearchIcon,
  UserIcon,
} from '../../components/ui/icons';
import type { RegisterPageState } from '../auth/navigationState';
import { useSession } from '../auth/useSession';
import styles from './NextSteps.module.css';

interface StepCardProps {
  icon: ReactNode;
  title: string;
  description: string;
  actions: ReactNode;
}

function StepCard({ icon, title, description, actions }: StepCardProps) {
  const headingId = useId();
  return (
    <Card aria-labelledby={headingId} className={styles.card}>
      <span className={styles.icon}>{icon}</span>
      <h2 id={headingId} className={styles.title}>
        {title}
      </h2>
      <p className={styles.description}>{description}</p>
      <div className={styles.actions}>{actions}</div>
    </Card>
  );
}

const CANDIDATE_SIGN_UP: RegisterPageState = { accountType: 'Candidate' };
const EMPLOYER_SIGN_UP: RegisterPageState = { accountType: 'Employer' };

/** What visitors, candidates, and employers can do next, with links to those workflows. */
export function NextSteps() {
  const session = useSession();
  const role = session?.user.role;

  if (role === 'Candidate') {
    return (
      <div className={styles.grid}>
        <StepCard
          icon={<SearchIcon />}
          title="Find your next role"
          description="Search published jobs by title, company, location, work mode, and employment type."
          actions={<ButtonLink to="/jobs">Browse jobs</ButtonLink>}
        />
        <StepCard
          icon={<FileTextIcon />}
          title="Follow your applications"
          description="See every job you applied for and whether the employer has reviewed it."
          actions={
            <ButtonLink to="/applications" variant="secondary">
              My applications
            </ButtonLink>
          }
        />
      </div>
    );
  }

  if (role === 'Employer') {
    return (
      <div className={styles.grid}>
        <StepCard
          icon={<PlusIcon />}
          title="Publish a job"
          description="Describe the role; it appears in public job search as soon as you save it."
          actions={
            <ButtonLink to="/employer/jobs/new" icon={<PlusIcon />}>
              Post a job
            </ButtonLink>
          }
        />
        <StepCard
          icon={<BriefcaseIcon />}
          title="Manage your jobs"
          description="Edit or close your jobs and review the candidates who applied."
          actions={
            <ButtonLink to="/employer/jobs" variant="secondary">
              My jobs
            </ButtonLink>
          }
        />
      </div>
    );
  }

  return (
    <div className={styles.grid}>
      <StepCard
        icon={<UserIcon />}
        title="For candidates"
        description="Search jobs, apply with a cover letter and an optional résumé link, and follow the status of each application."
        actions={
          <ButtonLink to="/register" state={CANDIDATE_SIGN_UP}>
            Create a candidate account
          </ButtonLink>
        }
      />
      <StepCard
        icon={<BriefcaseIcon />}
        title="For employers"
        description="Publish jobs, keep them up to date, and review the candidates who apply."
        actions={
          <ButtonLink to="/register" state={EMPLOYER_SIGN_UP} variant="secondary">
            Create an employer account
          </ButtonLink>
        }
      />
    </div>
  );
}
