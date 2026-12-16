import type { ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { getLastJobsSearchUrl } from "../../utils/navigationState";
import { Button } from "../ui/Button";
import styles from "./AppLayout.module.css";

export interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { status, user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const authLinkState = /^\/jobs\/\d+$/.test(location.pathname)
    ? {
        from: `${location.pathname}${location.search}`,
        backTo: getLastJobsSearchUrl(),
      }
    : undefined;

  function handleLogout() {
    logout();
    navigate("/login", {
      replace: true,
      state: { notice: "You have been logged out." },
    });
  }

  return (
    <div className={styles.shell}>
      <a href="#main-content" className={styles.skipLink}>
        Skip to main content
      </a>

      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link to="/" className={styles.brand}>
            <span className={styles.brandMark} aria-hidden="true">
              JB
            </span>
            <span>JobBoard</span>
          </Link>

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

              {status === "authenticated" && user ? (
                <>
                  {user.role === "Candidate" && (
                    <li>
                      <NavLink
                        to="/applications"
                        className={({ isActive }) =>
                          isActive ? `${styles.navLink} ${styles.navLinkActive}` : styles.navLink
                        }
                      >
                        My applications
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
                          Manage jobs
                        </NavLink>
                      </li>
                      <li>
                        <NavLink
                          to="/employer/jobs/new"
                          className={({ isActive }) =>
                            isActive
                              ? `${styles.navLink} ${styles.navLinkActive}`
                              : styles.navLinkPrimary
                          }
                        >
                          Post a job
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
                  <li className={styles.userSummary} aria-label="Signed in user">
                    <span className={styles.userEmail}>{user.email}</span>
                    <span className={styles.userRole}>{user.role}</span>
                  </li>
                  <li>
                    <Button
                      variant="secondary"
                      onClick={handleLogout}
                      className={styles.logoutButton}
                    >
                      Log out
                    </Button>
                  </li>
                </>
              ) : (
                <>
                  <li>
                    <NavLink
                      to="/login"
                      state={authLinkState}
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
                      state={authLinkState}
                      className={({ isActive }) =>
                        isActive
                          ? `${styles.navLink} ${styles.navLinkActive}`
                          : styles.navLinkPrimary
                      }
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

      <main id="main-content" className={styles.main} tabIndex={-1}>
        {children}
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <p>JobBoard Recruitment Platform</p>
          <Link to="/status">System status</Link>
        </div>
      </footer>
    </div>
  );
}
