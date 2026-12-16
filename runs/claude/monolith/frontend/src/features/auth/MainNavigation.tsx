import { HeaderNav, HeaderNavLink } from '../../components/layout/HeaderNav';
import { BriefcaseIcon, FileTextIcon, SearchIcon } from '../../components/ui/icons';
import { useSession } from './useSession';

/** Primary header links: job search for everyone, plus the dashboard of the account type. */
export function MainNavigation() {
  const session = useSession();

  return (
    <HeaderNav label="Main" placement="start">
      <HeaderNavLink to="/jobs" end icon={<SearchIcon />}>
        Find jobs
      </HeaderNavLink>
      {session?.user.role === 'Employer' ? (
        <HeaderNavLink to="/employer/jobs" icon={<BriefcaseIcon />}>
          My jobs
        </HeaderNavLink>
      ) : null}
      {session?.user.role === 'Candidate' ? (
        <HeaderNavLink to="/applications" icon={<FileTextIcon />}>
          My applications
        </HeaderNavLink>
      ) : null}
    </HeaderNav>
  );
}
