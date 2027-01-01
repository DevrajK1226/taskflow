import { Link, NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import OrgSwitcher from './OrgSwitcher.jsx';

export default function AppLayout() {
  const { user, logout } = useAuth();

  return (
    <div className="app-shell">
      <header className="app-header">
        <Link to="/" className="brand">
          TaskFlow
        </Link>
        <OrgSwitcher />
        <nav className="nav">
          <NavLink to="/" end>
            Dashboard
          </NavLink>
          <NavLink to="/members">Members</NavLink>
        </nav>
        <div className="header-right">
          <span className="muted">{user.name}</span>
          <button className="btn-secondary" onClick={logout}>
            Log out
          </button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
