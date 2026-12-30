import { describe, it, expect, vi } from 'vitest';
import crypto from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import Invite from '../src/models/Invite.js';
import Membership from '../src/models/Membership.js';
import { scoped, unscoped, TenantScopeError } from '../src/utils/tenantScope.js';
import { runWithTenant } from '../src/utils/tenantContext.js';
import { requireAuth } from '../src/middleware/auth.js';
import { requireOrg } from '../src/middleware/org.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { asyncHandler } from '../src/utils/asyncHandler.js';
import { makeUser, makeOrg } from './helpers.js';

const makeInvite = (orgId, invitedBy, email) =>
  Invite.create({
    orgId,
    email,
    role: 'member',
    tokenHash: crypto.randomBytes(16).toString('hex'),
    invitedBy,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });

// Runs the callback the way a request would: inside the active organization
const inOrg = (orgId, fn) => runWithTenant(orgId, fn);

// Two organizations, each with one owner and one invite
async function twoOrgs() {
  const a = await makeUser('Owner A', 'a@example.com');
  const b = await makeUser('Owner B', 'b@example.com');
  const orgA = await makeOrg(a, 'Org A');
  const orgB = await makeOrg(b, 'Org B');
  const invA = await makeInvite(orgA, a.id, 'inv-a@example.com');
  const invB = await makeInvite(orgB, b.id, 'inv-b@example.com');
  return { a, b, orgA, orgB, invA, invB };
}

describe('scoped() helper', () => {
  it('only sees documents of its own organization', async () => {
    const { orgA, invA } = await twoOrgs();
    const found = await scoped(Invite, orgA).find();

    expect(found.map((i) => i.id)).toEqual([invA.id]);
  });

  it('cannot be pointed at another organization through the filter', async () => {
    const { orgA, orgB, invA } = await twoOrgs();
    const found = await scoped(Invite, orgA).find({ orgId: orgB });

    expect(found.map((i) => i.id)).toEqual([invA.id]);
  });

  it('does not find a document of another organization by id', async () => {
    const { orgA, invB } = await twoOrgs();
    expect(await scoped(Invite, orgA).findById(invB.id)).toBeNull();
  });

  it('stamps its own orgId on new documents, even if the data names another', async () => {
    const { a, orgA, orgB } = await twoOrgs();
    const created = await scoped(Invite, orgA).create({
      orgId: orgB,
      email: 'new@example.com',
      role: 'member',
      tokenHash: crypto.randomBytes(16).toString('hex'),
      invitedBy: a.id,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    expect(String(created.orgId)).toBe(orgA);
  });

  it('cannot update or delete documents of another organization', async () => {
    const { orgA, invB } = await twoOrgs();

    const updated = await scoped(Invite, orgA).updateOne({ _id: invB.id }, { role: 'admin' });
    expect(updated.matchedCount).toBe(0);

    const deleted = await scoped(Invite, orgA).deleteOne({ _id: invB.id });
    expect(deleted.deletedCount).toBe(0);

    const still = await Invite.findById(invB.id);
    expect(still.role).toBe('member');
  });
});

describe('guard inside an organization request', () => {
  it('blocks a query that has no orgId', async () => {
    const { orgA } = await twoOrgs();
    await expect(
      inOrg(orgA, async () => await Invite.find({ email: 'inv-a@example.com' }))
    ).rejects.toThrow(TenantScopeError);
  });

  it('blocks the classic leak: finding a document by id alone', async () => {
    const { orgA, b } = await twoOrgs();
    const membershipOfB = await Membership.findOne({ userId: b.id });

    await expect(
      inOrg(orgA, async () => await Membership.findById(membershipOfB.id))
    ).rejects.toThrow(TenantScopeError);
  });

  it('blocks a filter that names another organization', async () => {
    const { orgA, orgB } = await twoOrgs();
    await expect(
      inOrg(orgA, async () => await Invite.find({ orgId: orgB }))
    ).rejects.toThrow(TenantScopeError);
  });

  it('blocks operator tricks such as $ne', async () => {
    const { orgA } = await twoOrgs();
    await expect(
      inOrg(orgA, async () => await Invite.find({ orgId: { $ne: orgA } }))
    ).rejects.toThrow(TenantScopeError);
  });

  it('allows queries that name the active organization', async () => {
    const { orgA } = await twoOrgs();

    const withString = await inOrg(orgA, async () => await Invite.find({ orgId: orgA }));
    expect(withString).toHaveLength(1);

    const withObjectId = await inOrg(
      orgA,
      async () => await Invite.find({ orgId: new mongoose.Types.ObjectId(orgA) })
    );
    expect(withObjectId).toHaveLength(1);
  });

  it('allows a query that is explicitly marked unscoped', async () => {
    const { orgA } = await twoOrgs();
    const all = await inOrg(orgA, async () => await unscoped(Invite.find({})));
    expect(all).toHaveLength(2);
  });

  it('blocks saving a document for another organization', async () => {
    const { a, orgA, orgB } = await twoOrgs();

    await expect(
      inOrg(orgA, async () =>
        await Invite.create({
          orgId: orgB,
          email: 'x@example.com',
          role: 'member',
          tokenHash: crypto.randomBytes(16).toString('hex'),
          invitedBy: a.id,
          expiresAt: new Date(Date.now() + 1000),
        })
      )
    ).rejects.toThrow(TenantScopeError);

    expect(await Invite.countDocuments({ orgId: orgB })).toBe(1);
  });

  it('blocks aggregations that do not start with the active organization', async () => {
    const { orgA } = await twoOrgs();

    await expect(
      inOrg(orgA, async () => await Invite.aggregate([{ $match: { email: 'inv-a@example.com' } }]))
    ).rejects.toThrow(TenantScopeError);

    const ok = await inOrg(
      orgA,
      async () =>
        await Invite.aggregate([{ $match: { orgId: new mongoose.Types.ObjectId(orgA) } }])
    );
    expect(ok).toHaveLength(1);
  });

  it('does nothing outside an organization request', async () => {
    await twoOrgs();
    expect(await Invite.find({})).toHaveLength(2);
  });
});

describe('safety net over HTTP', () => {
  // A deliberately buggy app: one route forgets the orgId filter, one does it right
  function buggyApp() {
    const app = express();
    app.get(
      '/all-memberships',
      requireAuth,
      requireOrg,
      asyncHandler(async (_req, res) => {
        res.json({ memberships: await Membership.find({}) }); // BUG: forgot orgId
      })
    );
    app.get(
      '/my-memberships',
      requireAuth,
      requireOrg,
      asyncHandler(async (req, res) => {
        res.json({ memberships: await scoped(Membership, req.orgId).find() });
      })
    );
    app.use(errorHandler);
    return app;
  }

  it('turns a forgotten orgId filter into an error instead of a data leak', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { a, orgA } = await twoOrgs();

    const res = await request(buggyApp())
      .get('/all-memberships')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .set('x-org-id', orgA);

    expect(res.status).toBe(500);
    expect(res.body).not.toHaveProperty('memberships');
    expect(res.body.error.message).toBe('Something went wrong');
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('returns only the active organization when scoped() is used', async () => {
    const { a, orgA } = await twoOrgs();

    const res = await request(buggyApp())
      .get('/my-memberships')
      .set('Authorization', `Bearer ${a.accessToken}`)
      .set('x-org-id', orgA);

    expect(res.status).toBe(200);
    expect(res.body.memberships).toHaveLength(1);
    expect(String(res.body.memberships[0].orgId)).toBe(orgA);
  });
});
