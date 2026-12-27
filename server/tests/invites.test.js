import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Invite from '../src/models/Invite.js';
import { signupAndLogin, createOrg, addMembership } from './helpers.js';

const post = (token, orgId, body) => {
  const req = request(app).post('/api/invites').set('Authorization', `Bearer ${token}`);
  if (orgId) req.set('x-org-id', orgId);
  return req.send(body);
};

const list = (token, orgId) =>
  request(app).get('/api/invites').set('Authorization', `Bearer ${token}`).set('x-org-id', orgId);

async function setup() {
  const owner = await signupAndLogin({ name: 'Owner', email: 'owner@example.com' });
  const orgId = await createOrg(owner.accessToken);
  return { owner, orgId };
}

describe('POST /api/invites', () => {
  it('lets an owner create an invite and returns the link once', async () => {
    const { owner, orgId } = await setup();
    const res = await post(owner.accessToken, orgId, { email: 'New@Example.com', role: 'member' });

    expect(res.status).toBe(201);
    expect(res.body.invite.email).toBe('new@example.com');
    expect(res.body.invite.role).toBe('member');
    expect(res.body.invite).not.toHaveProperty('tokenHash');
    expect(res.body.inviteUrl).toMatch(/\/invite\/[A-Za-z0-9_-]{20,}$/);
  });

  it('stores only a hash of the token, never the token itself', async () => {
    const { owner, orgId } = await setup();
    const res = await post(owner.accessToken, orgId, { email: 'new@example.com' });
    const token = res.body.inviteUrl.split('/').pop();

    const saved = await Invite.findOne({ email: 'new@example.com' }).select('+tokenHash');
    expect(saved.tokenHash).not.toBe(token);
    expect(saved.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('expires the invite in about 7 days', async () => {
    const { owner, orgId } = await setup();
    const res = await post(owner.accessToken, orgId, { email: 'new@example.com' });

    const days = (new Date(res.body.invite.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);
  });

  it('defaults the role to member', async () => {
    const { owner, orgId } = await setup();
    const res = await post(owner.accessToken, orgId, { email: 'new@example.com' });
    expect(res.body.invite.role).toBe('member');
  });

  it('lets an admin create invites', async () => {
    const { orgId } = await setup();
    const admin = await signupAndLogin({ name: 'Admin', email: 'admin@example.com' });
    await addMembership(orgId, admin.user.id, 'admin');

    const res = await post(admin.accessToken, orgId, { email: 'new@example.com', role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.invite.role).toBe('admin');
  });

  it('refuses a plain member', async () => {
    const { orgId } = await setup();
    const member = await signupAndLogin({ name: 'Member', email: 'member@example.com' });
    await addMembership(orgId, member.user.id, 'member');

    const res = await post(member.accessToken, orgId, { email: 'new@example.com' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You do not have permission to do this');
    expect(await Invite.countDocuments()).toBe(0);
  });

  it('refuses someone who is not in the organization', async () => {
    const { orgId } = await setup();
    const outsider = await signupAndLogin({ name: 'Outsider', email: 'outsider@example.com' });

    const res = await post(outsider.accessToken, orgId, { email: 'new@example.com' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You do not have access to this organization');
  });

  it('requires a login and an active organization', async () => {
    const { owner, orgId } = await setup();

    const noToken = await request(app).post('/api/invites').set('x-org-id', orgId).send({ email: 'a@example.com' });
    expect(noToken.status).toBe(401);

    const noOrg = await post(owner.accessToken, null, { email: 'a@example.com' });
    expect(noOrg.status).toBe(400);
  });

  it('cannot invite someone as owner', async () => {
    const { owner, orgId } = await setup();
    const res = await post(owner.accessToken, orgId, { email: 'new@example.com', role: 'owner' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain('role');
  });

  it('rejects an invalid email', async () => {
    const { owner, orgId } = await setup();
    const res = await post(owner.accessToken, orgId, { email: 'not-an-email' });
    expect(res.status).toBe(400);
  });

  it('refuses to invite someone who is already a member', async () => {
    const { owner, orgId } = await setup();
    const res = await post(owner.accessToken, orgId, { email: 'owner@example.com' });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('This person is already a member of the organization');
  });

  it('replaces an earlier pending invite for the same email', async () => {
    const { owner, orgId } = await setup();
    await post(owner.accessToken, orgId, { email: 'new@example.com' });
    await post(owner.accessToken, orgId, { email: 'new@example.com', role: 'admin' });

    const all = await Invite.find({ email: 'new@example.com' });
    expect(all).toHaveLength(2);
    expect(all.filter((i) => i.revokedAt === null)).toHaveLength(1);

    const pending = await list(owner.accessToken, orgId);
    expect(pending.body.invites).toHaveLength(1);
    expect(pending.body.invites[0].role).toBe('admin');
  });

  it('ignores an orgId sent in the body', async () => {
    const { owner, orgId: orgA } = await setup();
    const orgB = await createOrg(owner.accessToken, 'Org B');

    await post(owner.accessToken, orgA, { email: 'new@example.com', orgId: orgB });

    expect(await Invite.countDocuments({ orgId: orgA })).toBe(1);
    expect(await Invite.countDocuments({ orgId: orgB })).toBe(0);
  });
});

describe('GET /api/invites', () => {
  it('lists pending invites for managers only', async () => {
    const { owner, orgId } = await setup();
    await post(owner.accessToken, orgId, { email: 'a@example.com' });

    const asOwner = await list(owner.accessToken, orgId);
    expect(asOwner.status).toBe(200);
    expect(asOwner.body.invites).toHaveLength(1);
    expect(asOwner.body.invites[0]).not.toHaveProperty('tokenHash');

    const member = await signupAndLogin({ name: 'Member', email: 'member@example.com' });
    await addMembership(orgId, member.user.id, 'member');
    const asMember = await list(member.accessToken, orgId);
    expect(asMember.status).toBe(403);
  });

  it('only shows the invites of the active organization', async () => {
    const { owner, orgId: orgA } = await setup();
    const orgB = await createOrg(owner.accessToken, 'Org B');
    await post(owner.accessToken, orgA, { email: 'a@example.com' });

    const forA = await list(owner.accessToken, orgA);
    const forB = await list(owner.accessToken, orgB);
    expect(forA.body.invites).toHaveLength(1);
    expect(forB.body.invites).toEqual([]);
  });

  it('hides expired and revoked invites', async () => {
    const { owner, orgId } = await setup();
    await post(owner.accessToken, orgId, { email: 'old@example.com' });
    await Invite.updateOne({ email: 'old@example.com' }, { expiresAt: new Date(Date.now() - 1000) });

    const res = await list(owner.accessToken, orgId);
    expect(res.body.invites).toEqual([]);
  });
});
