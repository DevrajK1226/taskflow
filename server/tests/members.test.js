import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Membership from '../src/models/Membership.js';
import { can, outranks, canGrant } from '../src/constants/permissions.js';
import { requirePermission } from '../src/middleware/requirePermission.js';
import { makeUser, makeOrg, addMembership, createInvite } from './helpers.js';

const api = (method, token, orgId, path = '', body) => {
  const req = request(app)[method](`/api/members${path}`).set('Authorization', `Bearer ${token}`);
  if (orgId) req.set('x-org-id', orgId);
  return body === undefined ? req : req.send(body);
};

// One owner, one admin and one plain member in the same organization
async function setup() {
  const owner = await makeUser('Owner', 'owner@example.com');
  const admin = await makeUser('Admin', 'admin@example.com');
  const member = await makeUser('Member', 'member@example.com');
  const orgId = await makeOrg(owner);
  const adminM = await addMembership(orgId, admin.id, 'admin');
  const memberM = await addMembership(orgId, member.id, 'member');
  const ownerM = await Membership.findOne({ orgId, userId: owner.id });
  return { orgId, owner, admin, member, ownerM, adminM, memberM };
}

// A second admin, for "admins cannot manage other admins"
async function addSecondAdmin(orgId) {
  const admin2 = await makeUser('Admin Two', 'admin2@example.com');
  const admin2M = await addMembership(orgId, admin2.id, 'admin');
  return { admin2, admin2M };
}

// A membership that belongs to a DIFFERENT organization
async function otherOrgMembership() {
  const stranger = await makeUser('Stranger', 'stranger@example.com');
  const otherOrg = await makeOrg(stranger, 'Other');
  const other = await makeUser('Other Member', 'other@example.com');
  const otherM = await addMembership(otherOrg, other.id, 'member');
  return { stranger, otherOrg, otherM };
}

describe('GET /api/members', () => {
  it('lists everyone in the organization, highest role first', async () => {
    const { orgId, owner } = await setup();
    const res = await api('get', owner.accessToken, orgId);

    expect(res.status).toBe(200);
    expect(res.body.members.map((m) => m.role)).toEqual(['owner', 'admin', 'member']);
    expect(res.body.members.map((m) => m.email)).toEqual([
      'owner@example.com',
      'admin@example.com',
      'member@example.com',
    ]);
    expect(res.body.members[0].name).toBe('Owner');
    expect(res.body.members[0]).not.toHaveProperty('passwordHash');
  });

  it('lets a plain member see their teammates', async () => {
    const { orgId, member } = await setup();
    const res = await api('get', member.accessToken, orgId);

    expect(res.status).toBe(200);
    expect(res.body.members).toHaveLength(3);
  });

  it('never includes members of another organization', async () => {
    const { orgId, owner } = await setup();
    await otherOrgMembership();

    const res = await api('get', owner.accessToken, orgId);
    const emails = res.body.members.map((m) => m.email);
    expect(emails).not.toContain('stranger@example.com');
    expect(emails).not.toContain('other@example.com');
  });

  it('refuses someone who is not in the organization', async () => {
    const { orgId } = await setup();
    const { stranger } = await otherOrgMembership();

    const res = await api('get', stranger.accessToken, orgId);
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You do not have access to this organization');
  });

  it('requires a login', async () => {
    const { orgId } = await setup();
    const res = await request(app).get('/api/members').set('x-org-id', orgId);
    expect(res.status).toBe(401);
  });
});

describe('PATCH /api/members/:membershipId', () => {
  it('lets the owner promote a member to admin', async () => {
    const { orgId, owner, memberM } = await setup();
    const res = await api('patch', owner.accessToken, orgId, `/${memberM.id}`, { role: 'admin' });

    expect(res.status).toBe(200);
    expect(res.body.member.role).toBe('admin');
    expect(res.body.member.email).toBe('member@example.com');
    expect((await Membership.findById(memberM.id)).role).toBe('admin');
  });

  it('lets the owner demote an admin to member', async () => {
    const { orgId, owner, adminM } = await setup();
    const res = await api('patch', owner.accessToken, orgId, `/${adminM.id}`, { role: 'member' });

    expect(res.status).toBe(200);
    expect((await Membership.findById(adminM.id)).role).toBe('member');
  });

  it('lets an admin promote a member to admin', async () => {
    const { orgId, admin, memberM } = await setup();
    const res = await api('patch', admin.accessToken, orgId, `/${memberM.id}`, { role: 'admin' });

    expect(res.status).toBe(200);
    expect((await Membership.findById(memberM.id)).role).toBe('admin');
  });

  it('does not let an admin change another admin', async () => {
    const { orgId, admin } = await setup();
    const { admin2M } = await addSecondAdmin(orgId);

    const res = await api('patch', admin.accessToken, orgId, `/${admin2M.id}`, { role: 'member' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You can only manage members with a lower role than yours');
    expect((await Membership.findById(admin2M.id)).role).toBe('admin');
  });

  it('never lets anyone change the owner', async () => {
    const { orgId, owner, admin, ownerM } = await setup();

    const byAdmin = await api('patch', admin.accessToken, orgId, `/${ownerM.id}`, { role: 'member' });
    expect(byAdmin.status).toBe(403);
    expect(byAdmin.body.error.message).toBe('The owner cannot be changed or removed');

    const bySelf = await api('patch', owner.accessToken, orgId, `/${ownerM.id}`, { role: 'member' });
    expect(bySelf.status).toBe(403);

    expect((await Membership.findById(ownerM.id)).role).toBe('owner');
  });

  it('does not let you change your own role', async () => {
    const { orgId, admin, adminM } = await setup();
    const res = await api('patch', admin.accessToken, orgId, `/${adminM.id}`, { role: 'member' });

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You cannot change your own membership');
    expect((await Membership.findById(adminM.id)).role).toBe('admin');
  });

  it('does not let a plain member change roles', async () => {
    const { orgId, member, adminM } = await setup();
    const res = await api('patch', member.accessToken, orgId, `/${adminM.id}`, { role: 'member' });

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You do not have permission to do this');
    expect((await Membership.findById(adminM.id)).role).toBe('admin');
  });

  it('cannot make someone an owner through this endpoint', async () => {
    const { orgId, owner, memberM } = await setup();
    const res = await api('patch', owner.accessToken, orgId, `/${memberM.id}`, { role: 'owner' });

    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain('role');
    expect((await Membership.findById(memberM.id)).role).toBe('member');
  });

  it('rejects a missing or invalid role', async () => {
    const { orgId, owner, memberM } = await setup();

    const missing = await api('patch', owner.accessToken, orgId, `/${memberM.id}`, {});
    expect(missing.status).toBe(400);

    const invalid = await api('patch', owner.accessToken, orgId, `/${memberM.id}`, { role: 'superuser' });
    expect(invalid.status).toBe(400);
  });

  it('returns 404 for an unknown id and 400 for a malformed id', async () => {
    const { orgId, owner } = await setup();

    const unknown = await api('patch', owner.accessToken, orgId, '/000000000000000000000000', { role: 'admin' });
    expect(unknown.status).toBe(404);

    const malformed = await api('patch', owner.accessToken, orgId, '/123', { role: 'admin' });
    expect(malformed.status).toBe(400);
  });

  it('cannot touch a membership that belongs to another organization', async () => {
    const { orgId, owner } = await setup();
    const { otherM } = await otherOrgMembership();

    const res = await api('patch', owner.accessToken, orgId, `/${otherM.id}`, { role: 'admin' });
    expect(res.status).toBe(404);
    expect((await Membership.findById(otherM.id)).role).toBe('member');
  });

  it('takes effect immediately, with no stale role in the token', async () => {
    const { orgId, owner, admin, adminM } = await setup();

    const before = await createInvite(admin.accessToken, orgId, 'a@example.com');
    expect(before.res.status).toBe(201);

    await api('patch', owner.accessToken, orgId, `/${adminM.id}`, { role: 'member' });

    const after = await createInvite(admin.accessToken, orgId, 'b@example.com');
    expect(after.res.status).toBe(403);
  });

  it('ignores extra fields such as orgId and userId', async () => {
    const { orgId, owner, member, memberM } = await setup();
    const { stranger, otherOrg } = await otherOrgMembership();

    const res = await api('patch', owner.accessToken, orgId, `/${memberM.id}`, {
      role: 'admin',
      orgId: otherOrg,
      userId: stranger.id,
    });

    expect(res.status).toBe(200);
    const saved = await Membership.findById(memberM.id);
    expect(String(saved.orgId)).toBe(orgId);
    expect(String(saved.userId)).toBe(member.id);
    expect(saved.role).toBe('admin');
  });
});

describe('DELETE /api/members/:membershipId', () => {
  it('lets the owner remove a member, who loses access immediately', async () => {
    const { orgId, owner, member, memberM } = await setup();
    const res = await api('delete', owner.accessToken, orgId, `/${memberM.id}`);

    expect(res.status).toBe(204);
    expect(await Membership.findById(memberM.id)).toBeNull();

    const after = await request(app)
      .get('/api/orgs/current')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .set('x-org-id', orgId);
    expect(after.status).toBe(403);
  });

  it('lets the owner remove an admin', async () => {
    const { orgId, owner, adminM } = await setup();
    const res = await api('delete', owner.accessToken, orgId, `/${adminM.id}`);

    expect(res.status).toBe(204);
    expect(await Membership.findById(adminM.id)).toBeNull();
  });

  it('lets an admin remove a member', async () => {
    const { orgId, admin, memberM } = await setup();
    const res = await api('delete', admin.accessToken, orgId, `/${memberM.id}`);

    expect(res.status).toBe(204);
    expect(await Membership.findById(memberM.id)).toBeNull();
  });

  it('does not let an admin remove another admin', async () => {
    const { orgId, admin } = await setup();
    const { admin2M } = await addSecondAdmin(orgId);

    const res = await api('delete', admin.accessToken, orgId, `/${admin2M.id}`);
    expect(res.status).toBe(403);
    expect(await Membership.findById(admin2M.id)).not.toBeNull();
  });

  it('never lets anyone remove the owner', async () => {
    const { orgId, owner, admin, ownerM } = await setup();

    const byAdmin = await api('delete', admin.accessToken, orgId, `/${ownerM.id}`);
    expect(byAdmin.status).toBe(403);
    expect(byAdmin.body.error.message).toBe('The owner cannot be changed or removed');

    const bySelf = await api('delete', owner.accessToken, orgId, `/${ownerM.id}`);
    expect(bySelf.status).toBe(403);

    expect(await Membership.findById(ownerM.id)).not.toBeNull();
  });

  it('does not let you remove yourself', async () => {
    const { orgId, admin, adminM } = await setup();
    const res = await api('delete', admin.accessToken, orgId, `/${adminM.id}`);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You cannot change your own membership');
    expect(await Membership.findById(adminM.id)).not.toBeNull();
  });

  it('does not let a plain member remove anyone', async () => {
    const { orgId, member, adminM } = await setup();
    const res = await api('delete', member.accessToken, orgId, `/${adminM.id}`);

    expect(res.status).toBe(403);
    expect(res.body.error.message).toBe('You do not have permission to do this');
    expect(await Membership.findById(adminM.id)).not.toBeNull();
  });

  it('cannot remove a membership that belongs to another organization', async () => {
    const { orgId, owner } = await setup();
    const { otherM } = await otherOrgMembership();

    const res = await api('delete', owner.accessToken, orgId, `/${otherM.id}`);
    expect(res.status).toBe(404);
    expect(await Membership.findById(otherM.id)).not.toBeNull();
  });

  it('lets a removed person be invited again', async () => {
    const { orgId, owner, memberM } = await setup();
    await api('delete', owner.accessToken, orgId, `/${memberM.id}`);

    const invite = await createInvite(owner.accessToken, orgId, 'member@example.com');
    expect(invite.res.status).toBe(201);
  });
});

describe('permission rules', () => {
  it('allows and denies actions by role', () => {
    expect(can('owner', 'billing:manage')).toBe(true);
    expect(can('admin', 'billing:manage')).toBe(false);
    expect(can('admin', 'members:update-role')).toBe(true);
    expect(can('member', 'members:update-role')).toBe(false);
    expect(can('member', 'members:list')).toBe(true);
  });

  it('denies unknown permissions and unknown roles', () => {
    expect(can('owner', 'nothing:here')).toBe(false);
    expect(can('superuser', 'members:list')).toBe(false);
  });

  it('lets a role manage only strictly lower roles', () => {
    expect(outranks('owner', 'admin')).toBe(true);
    expect(outranks('owner', 'member')).toBe(true);
    expect(outranks('admin', 'member')).toBe(true);
    expect(outranks('admin', 'admin')).toBe(false);
    expect(outranks('admin', 'owner')).toBe(false);
    expect(outranks('member', 'member')).toBe(false);
    expect(outranks('admin', 'unknown')).toBe(false);
  });

  it('never lets a role grant something above its own', () => {
    expect(canGrant('owner', 'admin')).toBe(true);
    expect(canGrant('admin', 'admin')).toBe(true);
    expect(canGrant('admin', 'member')).toBe(true);
    expect(canGrant('admin', 'owner')).toBe(false);
    expect(canGrant('member', 'admin')).toBe(false);
  });

  it('fails loudly at startup for a misspelled permission', () => {
    expect(() => requirePermission('members:updte-role')).toThrow(/Unknown permission/);
  });
});
