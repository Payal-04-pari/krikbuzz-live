import { useAuth } from '../context/AuthContext';

export type PageRoute = 'home' | 'match' | 'auth' | 'admin';

interface NavbarProps {
  route: PageRoute;
  onNavigate: (route: PageRoute) => void;
}

export function Navbar({ route, onNavigate }: NavbarProps) {
  const { user, logout } = useAuth();

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <button className="brand" onClick={() => onNavigate('home')} aria-label="Krikbuzz Live home">
          <span className="brand-mark" aria-hidden="true">K</span>
          <span>Krikbuzz <span style={{ color: 'var(--green)' }}>Live</span></span>
        </button>

        <nav className="nav-links" aria-label="Primary navigation">
          <button
            className={`nav-btn ${route === 'home' ? 'active' : ''}`}
            onClick={() => onNavigate('home')}
          >
            Home
          </button>
          <button
            className={`nav-btn ${route === 'match' ? 'active' : ''}`}
            onClick={() => onNavigate('match')}
          >
            Live Match
          </button>
          {user?.role === 'admin' && (
            <button
              className={`nav-btn ${route === 'admin' ? 'active' : ''}`}
              onClick={() => onNavigate('admin')}
            >
              Admin
            </button>
          )}
          {user ? (
            <div className="user-pill">
              <span>{user.name}</span>
              <span className={`role-badge ${user.role === 'admin' ? 'admin' : ''}`}>{user.role}</span>
              <button
                className="btn btn-secondary btn-sm"
                onClick={logout}
                aria-label="Log out"
              >
                Out
              </button>
            </div>
          ) : (
            <button
              className={`nav-btn ${route === 'auth' ? 'active' : ''}`}
              onClick={() => onNavigate('auth')}
            >
              Log in
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
