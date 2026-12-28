import { NavLink, useNavigate } from "react-router-dom";

import { useAuth } from "../../hooks/useAuth";
import styles from "./Header.module.css";

export function Header() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate("/login", { replace: true, state: { loggedOut: true } });
  }

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <NavLink to="/" className={styles.brand} aria-label="JobBoard home">
          <span className={styles.brandMark} aria-hidden="true">
            JB
          </span>
          <span>JobBoard</span>
        </NavLink>

        <nav aria-label="Primary navigation" className={styles.nav}>
          <ul className={styles.navList}>
            <li>
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                }
              >
                Jobs
              </NavLink>
            </li>

            {isAuthenticated && user ? (
              <>
                {user.role === "Candidate" && (
                  <li>
                    <NavLink
                      to="/me/applications"
                      className={({ isActive }) =>
                        isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                      }
                    >
                      My Applications
                    </NavLink>
                  </li>
                )}
                {user.role === "Employer" && (
                  <>
                    <li>
                      <NavLink
                        to="/employer/jobs"
                        end
                        className={({ isActive }) =>
                          isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                        }
                      >
                        My Jobs
                      </NavLink>
                    </li>
                    <li>
                      <NavLink
                        to="/employer/jobs/new"
                        className={`${styles.navLink} ${styles.navLinkPrimary}`}
                      >
                        Post a Job
                      </NavLink>
                    </li>
                  </>
                )}
                <li>
                  <NavLink
                    to="/account"
                    className={({ isActive }) =>
                      isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                    }
                  >
                    Account
                  </NavLink>
                </li>
                <li>
                  <span className={styles.userChip} title={`${user.email} (${user.role})`}>
                    <span className={styles.userEmail}>{user.email}</span>
                    <span className={styles.userRole}>({user.role})</span>
                  </span>
                </li>
                <li>
                  <button
                    type="button"
                    className={styles.logoutButton}
                    onClick={handleLogout}
                  >
                    Log out
                  </button>
                </li>
              </>
            ) : (
              <>
                <li>
                  <NavLink
                    to="/login"
                    className={({ isActive }) =>
                      isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                    }
                  >
                    Log in
                  </NavLink>
                </li>
                <li>
                  <NavLink
                    to="/register"
                    className={`${styles.navLink} ${styles.navLinkPrimary}`}
                  >
                    Register
                  </NavLink>
                </li>
              </>
            )}
          </ul>
        </nav>
      </div>
    </header>
  );
}
