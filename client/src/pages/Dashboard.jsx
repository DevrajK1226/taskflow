import { useAuth } from '../auth/useAuth.js';

export default function Dashboard() {
  const { user, logout } = useAuth();

  return (
    <main className="page">
      <header className="topbar">
        <h1>TaskFlow</h1>
        <button onClick={logout}>Log out</button>
      </header>
      <p>
        Signed in as <strong>{user.name}</strong> ({user.email})
      </p>
      <p className="muted">Organizations come next (Day 8).</p>
    </main>
  );
}
