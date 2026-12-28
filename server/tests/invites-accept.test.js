import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Invite from '../src/models/Invite.js';
import Membership from '../src/models/Membership.js';
import { signupAndLogin, createOrg, addMembership, createInvite } from './helpers.js';

const accept = (accessToken, token) => {
  const req = request(app).post('/api/invites/accept');
  if (accessToken) req.set('Authorization', `Bearer ${accessToken}`);
  return req.send(token === undefined ? {} : { token });
};

// An owner with an org, a registered invitee, and a pending invite for that invitee
async function setup(role = 'member') {
  const owner = await signupAndLogin({ name: 'Owner', email: 'owner@example.com' });
  const orgId = await createOrg(owner.accessToken);
  const invitee = await signupAndLogin({ name: 'Invitee', email: 'invitee@example.com' });
  const { token } = await createInvite(owner.accessToken, orgId, 'invitee@example.com', role);
  return { owner, orgId, invitee, token };
}

describe('POST /api/invites/accept', () => {
  it('accepts a valid invite and creates the membership', async () => {
    const { orgId, invitee, token } = await setup();
    const res = await accept(invitee.accessToken, token);

    expect(res.status).toBe(201);
    expect(res.body.role).toBe('member');
    expect(res.body.organization.id).toBe(orgId);

    const membership = await Membership.findOne({ orgId, userId: invitee.user.id });
    expect(membership.role).toBe('member');
  });

  it('gives exactly the role that was invited', async () => {
    const { orgId, invitee, token } = await setup('admin');
    const res = await accept(invitee.accessToken, token);

    expect(res.status).toBe(201);
    const membership = await Membership.findOne({ orgId, userId: invitee.user.id });
    expect(membership.role).toBe('admin');
  });

  it('lets the new member use the organization straight away', async () => {
    const { orgId, invitee, token } = await setup();
    await accept(invitee.accessToken, token);

    const current = await request(app)
      .get('/api/orgs/current')
      .set('Authorization', `Bearer ${invitee.accessToken}`)
      .set('x-org-id', orgId);
    expect(current.status).toBe(200);
    expect(current.body.role).toBe('member');

    const mine = await request(app)
      .get('/api/orgs')
      .set('Authorization', `Bearer ${invitee.accessToken}`);
    expect(mine.body.organizations).toHaveLength(1);
  });

  it('marks the invite accepted and removes it from the pending list', async () => {
    const { owner, orgId, invitee, token } = await setup();
    await accept(invitee.accessToken, token);

    const saved = await Invite.findOne({ email: 'invitee@example.com' });
    expect(saved.acceptedAt).not.toBeNull();
    expect(String(saved.acceptedBy)).toBe(invitee.user.id);

    const pending = await request(app)
      .get('/api/invites')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .set('x-org-id', orgId);
    expect(pending.body.invites).toEqual([]);
  });

  it('requires a login', async () => {
    const { token } = await setup();
    const res = await accept(null, token);
    expect(res.status).toBe(401);
  });

  it('rejects a missing or malformed token', async () => {
    const { invitee } = await setup();
    expect((await accept(invitee.accessToken, undefined)).status).toBe(400);
    expect((await accept(invitee.accessToken, 'short')).status).toBe(400);
    expect((await accept(invitee.accessToken, 'not a valid token!!!!!!!!!!!')).status).toBe(400);
  });

  it('rejects an unknown token', async () => {
    const { invitee } = await setup();
    const res = await accept(invitee.accessToken, 'A'.repeat(43));
    expect(res.status).toBe(404);
  });

  it('refuses a user whose email does not match, and leaves the invite pending', async () => {
    const { orgId, token } = await setup();
    const other = await signupAndLogin({ name: 'Other', email: 'other@example.com' });

    const res = await accept(other.accessToken, token);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('This invite was sent to a different email address');

    expect(await Membership.countDocuments({ orgId, userId: other.user.id })).toBe(0);
    const saved = await Invite.findOne({ email: 'invitee@example.com' });
    expect(saved.acceptedAt).toBeNull();
  });

  it('cannot be used with the stored hash instead of the token', async () => {
    const { invitee } = await setup();
    const saved = await Invite.findOne({ email: 'invitee@example.com' }).select('+tokenHash');

    const res = await accept(invitee.accessToken, saved.tokenHash);
    expect(res.status).toBe(404);
  });

  it('rejects an invite that was already used', async () => {
    const { invitee, token } = await setup();
    await accept(invitee.accessToken, token);

    const again = await accept(invitee.accessToken, token);
    expect(again.status).toBe(410);
    expect(again.body.error.message).toBe('This invite has already been used');
  });

  it('rejects an expired invite and creates no membership', async () => {
    const { orgId, invitee, token } = await setup();
    await Invite.updateOne({ email: 'invitee@example.com' }, { expiresAt: new Date(Date.now() - 1000) });

    const res = await accept(invitee.accessToken, token);
    expect(res.status).toBe(410);
    expect(res.body.error.message).toBe('This invite has expired');
    expect(await Membership.countDocuments({ orgId, userId: invitee.user.id })).toBe(0);
  });

  it('rejects an old link after a newer invite replaced it', async () => {
    const { owner, orgId, invitee, token: oldToken } = await setup();
    const { token: newToken } = await createInvite(owner.accessToken, orgId, 'invitee@example.com', 'admin');

    const oldRes = await accept(invitee.accessToken, oldToken);
    expect(oldRes.status).toBe(410);

    const newRes = await accept(invitee.accessToken, newToken);
    expect(newRes.status).toBe(201);
    expect(newRes.body.role).toBe('admin');
  });

  it('refuses someone who is already a member', async () => {
    const { orgId, invitee, token } = await setup();
    await addMembership(orgId, invitee.user.id, 'member');

    const res = await accept(invitee.accessToken, token);
    expect(res.status).toBe(409);
    expect(await Membership.countDocuments({ orgId, userId: invitee.user.id })).toBe(1);
  });

  it('lets only one of two simultaneous accepts succeed', async () => {
    const { orgId, invitee, token } = await setup();

    const [a, b] = await Promise.all([
      accept(invitee.accessToken, token),
      accept(invitee.accessToken, token),
    ]);

    expect([a.status, b.status].sort()).toEqual([201, 410]);
    expect(await Membership.countDocuments({ orgId, userId: invitee.user.id })).toBe(1);
  });
});
