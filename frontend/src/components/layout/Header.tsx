import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

export function Header() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login', {
      replace: true,
      state: { statusMessage: 'You have been signed out.' },
    });
  }

  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <NavLink to="/" className="brand-link" aria-label="JobBoard home">
          <span className="brand-mark" aria-hidden="true">
            JB
          </span>
          <span>JobBoard</span>
        </NavLink>

        <nav className="primary-nav" aria-label="Primary navigation">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              isActive ? 'nav-link nav-link--active' : 'nav-link'
            }
          >
            Browse Jobs
          </NavLink>

          {isAuthenticated && user ? (
            <div className="nav-account">
              {user.role === 'Candidate' ? (
                <NavLink
                  to="/applications"
                  className={({ isActive }) =>
                    isActive ? 'nav-link nav-link--active' : 'nav-link'
                  }
                >
                  My Applications
                </NavLink>
              ) : null}

              {user.role === 'Employer' ? (
                <>
                  <NavLink
                    to="/employer/jobs"
                    end
                    className={({ isActive }) =>
                      isActive ? 'nav-link nav-link--active' : 'nav-link'
                    }
                  >
                    My Jobs
                  </NavLink>
                  <NavLink
                    to="/employer/jobs/new"
                    className={({ isActive }) =>
                      isActive ? 'nav-link nav-link--active' : 'nav-link'
                    }
                  >
                    Post a Job
                  </NavLink>
                </>
              ) : null}

              <NavLink
                to="/account"
                className={({ isActive }) =>
                  isActive ? 'nav-link nav-link--active' : 'nav-link'
                }
              >
                Account
              </NavLink>
              <Badge variant="neutral" label={user.role} />
              <span className="nav-user-email" title={user.email}>
                {user.email}
              </span>
              <Button variant="secondary" onClick={handleLogout}>
                Sign out
              </Button>
            </div>
          ) : (
            <div className="nav-account">
              <NavLink
                to="/login"
                className={({ isActive }) =>
                  isActive ? 'nav-link nav-link--active' : 'nav-link'
                }
              >
                Sign in
              </NavLink>
              <NavLink
                to="/register"
                className={({ isActive }) =>
                  isActive ? 'nav-link nav-link--active' : 'nav-link'
                }
              >
                Register
              </NavLink>
            </div>
          )}
        </nav>
      </div>
    </header>
  );
}
