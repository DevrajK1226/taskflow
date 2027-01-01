import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Invite from '../src/models/Invite.js';
import { makeUser, makeOrg, createInvite } from './helpers.js';

const preview = (token) =>
  request(app).post('/api/invites/preview').send(token === undefined ? {} : { token });

async function setup() {
  const owner = await makeUser('Owner', 'owner@example.com');
  const orgId = await makeOrg(owner, 'Acme Studio');
  const { token } = await createInvite(owner.accessToken, orgId, 'invitee@example.com', 'admin');
  return { owner, orgId, token };
}

describe('POST /api/invites/preview', () => {
  it('describes a valid invite without any login', async () => {
    const { token } = await setup();
    const res = await preview(token);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('valid');
    expect(res.body.organizationName).toBe('Acme Studio');
    expect(res.body.role).toBe('admin');
    expect(res.body.emailHint).toBe('i*****e@example.com');
  });

  it('never reveals the full email, the token or the hash', async () => {
    const { token } = await setup();
    const res = await preview(token);
    const text = JSON.stringify(res.body);

    expect(text).not.toContain('invitee@');
    expect(text).not.toContain(token);
    expect(text).not.toContain('tokenHash');
  });

  it('masks short email names', async () => {
    const { owner, orgId } = await setup();
    const two = await createInvite(owner.accessToken, orgId, 'ab@example.com');
    const three = await createInvite(owner.accessToken, orgId, 'abc@example.com');

    expect((await preview(two.token)).body.emailHint).toBe('a***@example.com');
    expect((await preview(three.token)).body.emailHint).toBe('a*c@example.com');
  });

  it('returns 404 for an unknown token', async () => {
    const res = await preview('A'.repeat(43));
    expect(res.status).toBe(404);
  });

  it('rejects a missing or malformed token', async () => {
    expect((await preview(undefined)).status).toBe(400);
    expect((await preview('short')).status).toBe(400);
  });

  it('reports an invite that was already used', async () => {
    const { token } = await setup();
    const invitee = await makeUser('Invitee', 'invitee@example.com');
    await request(app)
      .post('/api/invites/accept')
      .set('Authorization', `Bearer ${invitee.accessToken}`)
      .send({ token });

    const res = await preview(token);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('used');
  });

  it('reports an expired invite', async () => {
    const { token } = await setup();
    await Invite.updateOne({ email: 'invitee@example.com' }, { expiresAt: new Date(Date.now() - 1000) });

    expect((await preview(token)).body.status).toBe('expired');
  });

  it('reports an invite that a newer one replaced', async () => {
    const { owner, orgId, token: oldToken } = await setup();
    await createInvite(owner.accessToken, orgId, 'invitee@example.com');

    expect((await preview(oldToken)).body.status).toBe('revoked');
  });
});
