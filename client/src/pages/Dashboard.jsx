import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useOrg } from '../org/useOrg.js';
import { api } from '../api/client.js';
import FormError from '../components/FormError.jsx';

// Proves the x-org-id header works: the server checks our membership and answers
function ServerCheck() {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let ignore = false;
    api
      .get('/api/orgs/current', { org: true })
      .then((data) => {
        if (!ignore) setResult(data);
      })
      .catch((err) => {
        if (!ignore) setError(err.message);
      });
    return () => {
      ignore = true;
    };
  }, []);

  if (error) return <p className="muted">Server check failed: {error}</p>;
  if (!result) return <p className="muted">Checking with the server...</p>;
  return (
    <p className="muted">
      Verified by the server: you are <strong>{result.role}</strong> of {result.organization.name}.
    </p>
  );
}

export default function Dashboard() {
  const { memberships, activeOrg, role, loading, error, refresh } = useOrg();
  const location = useLocation();
  const navigate = useNavigate();

  // A one-time "you joined" message passed from the invite page
  const [joined] = useState(() => location.state?.joined ?? null);
  useEffect(() => {
    if (location.state?.joined) navigate(location.pathname, { replace: true, state: null });
  }, [location, navigate]);

  if (loading) return <p className="center-note">Loading organizations...</p>;

  if (error) {
    return (
      <main className="page">
        <FormError error={error} />
        <button onClick={refresh}>Try again</button>
      </main>
    );
  }

  if (!memberships?.length || !activeOrg) {
    return (
      <main className="page">
        <div className="card empty">
          <h1>Welcome to TaskFlow</h1>
          <p>You are not in any organization yet.</p>
          <Link className="button-link" to="/orgs/new">
            Create your first organization
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="page">
      {joined && (
        <p className="banner">
          You joined <strong>{joined}</strong>.
        </p>
      )}
      <div className="card">
        <h1>{activeOrg.name}</h1>
        <p>
          <span className="badge">{role}</span> <span className="muted">{activeOrg.slug}</span>
        </p>
        {/* key resets the check whenever you switch organizations */}
        <ServerCheck key={activeOrg.id} />
        <p className="muted">Tasks come next.</p>
      </div>
    </main>
  );
}
