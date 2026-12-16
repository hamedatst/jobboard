import { NavLink } from 'react-router-dom';

export function Header() {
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
            Platform Home
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
