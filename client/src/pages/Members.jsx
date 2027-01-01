import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../auth/useAuth.js';
import { useOrg } from '../org/useOrg.js';
import { ASSIGNABLE_ROLES, canManageMember, canManageMembers } from '../org/memberRules.js';
import FormError from '../components/FormError.jsx';

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function InviteForm({ onCreated }) {
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setCreated(null);
    setCopied(false);
    setSubmitting(true);
    try {
      const data = await api.post('/api/invites', { email, role: inviteRole }, { org: true });
      setCreated({ email: data.invite.email, url: data.inviteUrl });
      setEmail('');
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(created.url);
      setCopied(true);
    } catch {
      setCopied(false); // the link is also selectable in the box above
    }
  }

  return (
    <section className="card">
      <h2 className="section-title">Invite someone</h2>
      <FormError error={error} />

      <form className="inline-form" onSubmit={handleSubmit}>
        <label className="grow">
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            required
          />
        </label>

        <label>
          Role
          <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
            {ASSIGNABLE_ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>

        <button type="submit" disabled={submitting}>
          {submitting ? 'Creating...' : 'Create invite'}
        </button>
      </form>

      {created && (
        <div className="invite-box">
          <p>
            <strong>Invite created for {created.email}.</strong> Share this link. It is shown only
            once, works only for that email address, and expires in 7 days.
          </p>
          <div className="row">
            <input readOnly value={created.url} onFocus={(e) => e.target.select()} />
            <button type="button" onClick={copyLink}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="muted">Inviting the same email again replaces this link.</p>
        </div>
      )}
    </section>
  );
}

function MembersContent({ org, role, userId }) {
  const canManage = canManageMembers(role);
  const [data, setData] = useState(null); // null means "still loading"
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let ignore = false;

    Promise.all([
      api.get('/api/members', { org: true }),
      canManage ? api.get('/api/invites', { org: true }) : Promise.resolve({ invites: [] }),
    ])
      .then(([membersRes, invitesRes]) => {
        if (ignore) return;
        setData({ members: membersRes.members, invites: invitesRes.invites });
        setLoadError(null);
      })
      .catch((err) => {
        if (!ignore) setLoadError(err);
      });

    return () => {
      ignore = true;
    };
  }, [canManage, reloadKey]);

  async function changeRole(member, newRole) {
    if (newRole === member.role) return;
    setActionError(null);
    setBusyId(member.id);
    try {
      await api.patch(`/api/members/${member.id}`, { role: newRole }, { org: true });
      setData((d) => ({
        ...d,
        members: d.members.map((m) => (m.id === member.id ? { ...m, role: newRole } : m)),
      }));
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  }

  async function removeMember(member) {
    if (!window.confirm(`Remove ${member.name} from ${org.name}?`)) return;
    setActionError(null);
    setBusyId(member.id);
    try {
      await api.delete(`/api/members/${member.id}`, { org: true });
      setData((d) => ({ ...d, members: d.members.filter((m) => m.id !== member.id) }));
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="page wide">
      <h1>Members</h1>
      <p className="muted">{org.name}</p>

      <FormError error={loadError} />
      <FormError error={actionError} />
      {!data && !loadError && <p className="muted">Loading members...</p>}

      {data && (
        <>
          <section className="card">
            <h2 className="section-title">People ({data.members.length})</h2>
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    {canManage && <th>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.members.map((m) => {
                    const isSelf = m.userId === userId;
                    const manageable = canManageMember(role, m, isSelf);
                    return (
                      <tr key={m.id}>
                        <td>
                          {m.name}
                          {isSelf && <span className="you">(you)</span>}
                        </td>
                        <td>{m.email}</td>
                        <td>
                          {manageable ? (
                            <select
                              value={m.role}
                              disabled={busyId === m.id}
                              onChange={(e) => changeRole(m, e.target.value)}
                              aria-label={`Role for ${m.name}`}
                            >
                              {ASSIGNABLE_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {r}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="badge">{m.role}</span>
                          )}
                        </td>
                        {canManage && (
                          <td>
                            {manageable && (
                              <button
                                className="btn-danger"
                                disabled={busyId === m.id}
                                onClick={() => removeMember(m)}
                              >
                                Remove
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!canManage && (
              <p className="muted">Only owners and admins can change roles or remove people.</p>
            )}
          </section>

          {canManage && (
            <>
              <InviteForm onCreated={reload} />

              <section className="card">
                <h2 className="section-title">Pending invites ({data.invites.length})</h2>
                {data.invites.length === 0 ? (
                  <p className="muted">No pending invites.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Email</th>
                          <th>Role</th>
                          <th>Expires</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.invites.map((inv) => (
                          <tr key={inv.id}>
                            <td>{inv.email}</td>
                            <td>
                              <span className="badge">{inv.role}</span>
                            </td>
                            <td>{formatDate(inv.expiresAt)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </main>
  );
}

export default function Members() {
  const { user } = useAuth();
  const { activeOrg, role, loading } = useOrg();

  if (loading) return <p className="center-note">Loading...</p>;

  if (!activeOrg) {
    return (
      <main className="page">
        <div className="card empty">
          <p>Choose or create an organization first.</p>
          <Link className="button-link" to="/orgs/new">
            Create an organization
          </Link>
        </div>
      </main>
    );
  }

  // The key resets all state when you switch organizations
  return <MembersContent key={activeOrg.id} org={activeOrg} role={role} userId={user.id} />;
}


// http://localhost:5173/invite/u2xI1spQ5CUbnYs6leTPIzq9YtBYPH1L8RjPZQeE9qs