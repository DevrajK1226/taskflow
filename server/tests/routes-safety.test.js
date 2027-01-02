import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import { mounts } from '../src/routes/index.js';
import { PERMISSIONS } from '../src/constants/permissions.js';
import { ROLE_VALUES } from '../src/constants/roles.js';
import { buildRouteManifest } from './routeManifest.js';
import { makeUser, makeOrg, addMembership } from './helpers.js';

// ---------------------------------------------------------------------------------
// THE POLICY. A route that is in neither list below must be a full organization route.
// Adding a route to one of these lists is a security decision: explain it in code review.
// ---------------------------------------------------------------------------------
const PUBLIC = new Set([
  'GET /api/health',
  'POST /api/auth/signup',
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/invites/preview', // the secret invite token is the proof
]);

// Needs a login, but works across all of your organizations (no active org)
const LOGIN_ONLY = new Set([
  'GET /api/auth/me',
  'GET /api/orgs',
  'POST /api/orgs',
  'POST /api/invites/accept', // the user is not a member yet
]);

const DENIED = 'You do not have permission to do this';
const NO_ACCESS = 'You do not have access to this organization';

const routes = buildRouteManifest();
const keyOf = (r) => `${r.method} ${r.path}`;
const groupOf = (r) =>
  PUBLIC.has(keyOf(r)) ? 'public' : LOGIN_ONLY.has(keyOf(r)) ? 'login-only' : 'organization';

const orgRoutes = routes.filter((r) => groupOf(r) === 'organization');
const loginOnlyRoutes = routes.filter((r) => groupOf(r) === 'login-only');
const cases = (list) => list.map((r) => [keyOf(r), r]);

// Calls a route with placeholder ids, an empty body, and the chosen credentials
function call(route, { token, orgId } = {}) {
  const path = route.path.replace(/:\w+/g, '000000000000000000000000');
  const req = request(app)[route.method.toLowerCase()](path);
  if (token) req.set('Authorization', `Bearer ${token}`);
  if (orgId) req.set('x-org-id', orgId);
  return ['POST', 'PUT', 'PATCH'].includes(route.method) ? req.send({}) : req;
}

// An organization with one user per role, plus the owner of a DIFFERENT organization
async function orgWithRoles() {
  const owner = await makeUser('Owner', 'owner@example.com');
  const orgId = await makeOrg(owner);
  const users = { owner };

  for (const role of ['admin', 'member']) {
    const user = await makeUser(role, `${role}@example.com`);
    await addMembership(orgId, user.id, role);
    users[role] = user;
  }

  const outsider = await makeUser('Outsider', 'outsider@example.com');
  await makeOrg(outsider, 'Other Org');
  return { orgId, users, outsider };
}

function appStack() {
  try {
    const router = app.router; // Express 5
    if (router?.stack) return router.stack;
  } catch {
    // Express 4 throws when app.router is read
  }
  return app._router?.stack ?? null; // Express 4
}

describe('route inventory', () => {
  it('finds the routes of the API', () => {
    expect(routes.length).toBeGreaterThanOrEqual(15);
  });

  it('has no stale or overlapping entries in the allow-lists', () => {
    const known = new Set(routes.map(keyOf));
    for (const key of [...PUBLIC, ...LOGIN_ONLY]) {
      expect(known.has(key), `${key} is on an allow-list but no such route exists`).toBe(true);
    }
    for (const key of PUBLIC) {
      expect(LOGIN_ONLY.has(key), `${key} is on both allow-lists`).toBe(false);
    }
  });

  it('registers no routes directly on the app', () => {
    const stack = appStack();
    expect(stack, 'cannot inspect this version of Express').not.toBeNull();
    expect(stack.filter((layer) => layer.route)).toHaveLength(0);
  });

  it('mounts exactly the routers listed in routes/index.js', () => {
    const stack = appStack();
    expect(stack, 'cannot inspect this version of Express').not.toBeNull();
    expect(stack.filter((layer) => layer.name === 'router')).toHaveLength(mounts.length);
  });
});

describe('route protection (static)', () => {
  it.each(cases(routes))('%s has the guards its group requires', (_key, r) => {
    const group = groupOf(r);

    if (group === 'public') {
      expect(r.auth, 'a public route should not require a login; update PUBLIC if this changed').toBe(false);
      return;
    }

    expect(r.auth, 'requireAuth is missing').toBe(true);
    if (group === 'login-only') {
      expect(r.org, 'a login-only route must not use requireOrg; update LOGIN_ONLY if this changed').toBe(false);
      return;
    }

    expect(r.org, 'requireOrg is missing').toBe(true);
    expect(r.permissions.length, 'requirePermission(...) is missing').toBeGreaterThan(0);
    expect(r.orderOk, 'guards are in the wrong order: requireAuth, then requireOrg, then requirePermission').toBe(true);
  });
});

describe('organization routes (real requests)', () => {
  it.each(cases(orgRoutes))('%s refuses the wrong people and admits the right ones', async (_key, r) => {
    const { orgId, users, outsider } = await orgWithRoles();

    const loggedOut = await call(r, { orgId });
    expect(loggedOut.status, 'a logged-out visitor').toBe(401);

    const noOrg = await call(r, { token: users.owner.accessToken });
    expect(noOrg.status, 'a request with no x-org-id header').toBe(400);

    const foreign = await call(r, { token: outsider.accessToken, orgId });
    expect(foreign.status, 'the owner of a DIFFERENT organization').toBe(403);
    expect(foreign.body.error.message).toBe(NO_ACCESS);

    for (const role of ROLE_VALUES) {
      const allowed = r.permissions.every((p) => PERMISSIONS[p].includes(role));
      const res = await call(r, { token: users[role].accessToken, orgId });
      const message = res.body?.error?.message;

      if (allowed) {
        expect(res.status, `${role} should get past the guards`).not.toBe(401);
        expect(message, `${role} should not be denied by the permission table`).not.toBe(DENIED);
      } else {
        expect(res.status, `${role} should be refused`).toBe(403);
        expect(message, `${role} should get the permission message`).toBe(DENIED);
      }
    }
  });
});

describe('login-only routes (real requests)', () => {
  it.each(cases(loginOnlyRoutes))('%s refuses a visitor who is not logged in', async (_key, r) => {
    const res = await call(r);
    expect(res.status).toBe(401);
  });
});
