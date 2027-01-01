import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/useAuth.js';
import { useOrg } from '../org/useOrg.js';
import FormError from '../components/FormError.jsx';

const PROBLEMS = {
  used: 'This invite has already been used.',
  revoked: 'This invite is no longer valid. A newer invite may have replaced it.',
  expired: 'This invite has expired.',
};

function Shell({ children }) {
  return (
    <main className="auth-page">
      <div className="auth-card">{children}</div>
    </main>
  );
}

export default function InvitePage() {
  const { token } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, loading: authLoading, logout } = useAuth();
  const { loading: orgLoading, addMembership } = useOrg();

  const [preview, setPreview] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [accepting, setAccepting] = useState(false);
  const [acceptError, setAcceptError] = useState(null);

  // Public call: no login needed to see what the invite is for
  useEffect(() => {
    let ignore = false;

    api
      .post('/api/invites/preview', { token }, { auth: false })
      .then((data) => {
        if (!ignore) setPreview(data);
      })
      .catch((err) => {
        if (!ignore) setLoadError(err);
      });

    return () => {
      ignore = true;
    };
  }, [token]);

  async function handleAccept() {
    setAcceptError(null);
    setAccepting(true);
    try {
      const data = await api.post('/api/invites/accept', { token });
      addMembership(data.organization, data.role);
      // replace: the invite link does not stay in the browser history
      navigate('/', { replace: true, state: { joined: data.organization.name } });
    } catch (err) {
      setAcceptError(err);
      setAccepting(false);
    }
  }

  if (loadError) {
    const invalidLink = loadError.status === 400 || loadError.status === 404;
    return (
      <Shell>
        <h1>Invitation</h1>
        {invalidLink ? (
          <p>This invite link is not valid. Check that you copied the whole link, or ask for a new invite.</p>
        ) : (
          <FormError error={loadError} />
        )}
        <Link to="/">Go to TaskFlow</Link>
      </Shell>
    );
  }

  if (!preview || authLoading || (user && orgLoading)) {
    return <p className="center-note">Loading invite...</p>;
  }

  if (preview.status !== 'valid') {
    return (
      <Shell>
        <h1>Invitation to {preview.organizationName}</h1>
        <p>{PROBLEMS[preview.status]}</p>
        <p className="muted">Ask the person who invited you to send a new invite.</p>
        <Link to="/">Go to TaskFlow</Link>
      </Shell>
    );
  }

  const details = (
    <p>
      <strong>{preview.organizationName}</strong> invited you to join as{' '}
      <span className="badge">{preview.role}</span>
      <br />
      <span className="muted">Invite sent to {preview.emailHint}</span>
    </p>
  );

  if (!user) {
    return (
      <Shell>
        <h1>You are invited</h1>
        {details}
        <p className="muted">
          Log in or create an account with the email address this invite was sent to.
        </p>
        <Link className="button-link" to="/login" state={{ from: location }}>
          Log in
        </Link>
        <Link className="button-link secondary" to="/signup" state={{ from: location }}>
          Create an account
        </Link>
      </Shell>
    );
  }

  const blocked = [403, 409, 410].includes(acceptError?.status);

  return (
    <Shell>
      <h1>You are invited</h1>
      {details}
      <p className="muted">
        You are signed in as <strong>{user.email}</strong>.
      </p>

      <FormError error={acceptError} />

      {acceptError?.status === 409 && (
        <button onClick={() => navigate('/', { replace: true })}>Go to dashboard</button>
      )}

      {!blocked && (
        <button onClick={handleAccept} disabled={accepting}>
          {accepting ? 'Joining...' : 'Accept invitation'}
        </button>
      )}

      <button className="btn-secondary" onClick={logout}>
        Use a different account
      </button>
    </Shell>
  );
}
