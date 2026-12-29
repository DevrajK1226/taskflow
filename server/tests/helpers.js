import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Organization from '../src/models/Organization.js';
import Membership from '../src/models/Membership.js';
import { makeSlug } from '../src/utils/slug.js';
import { signAccessToken } from '../src/utils/tokens.js';

export const validUser = (overrides = {}) => ({
  name: 'Test User',
  email: 'test@example.com',
  password: 'Passw0rd123',
  ...overrides,
});

// Returns the login response (user, accessToken, refreshToken) plus the
// plain credentials that were used, under a separate name so nothing is overwritten
export async function signupAndLogin(overrides = {}) {
  const credentials = validUser(overrides);
  await request(app).post('/api/auth/signup').send(credentials);
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: credentials.email, password: credentials.password });
  return { credentials, ...res.body };
}

// Creates an organization through the API; the caller becomes its owner
export async function createOrg(accessToken, name = 'Acme') {
  const res = await request(app)
    .post('/api/orgs')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ name });
  return res.body.organization.id;
}

// Gives an existing user a role in an organization directly in the database
export function addMembership(orgId, userId, role) {
  return Membership.create({ orgId, userId, role });
}

// Creates an invite through the API and returns the raw token from the link
export async function createInvite(accessToken, orgId, email, role = 'member') {
  const res = await request(app)
    .post('/api/invites')
    .set('Authorization', `Bearer ${accessToken}`)
    .set('x-org-id', orgId)
    .send({ email, role });
  return { res, token: res.body.inviteUrl?.split('/').pop() };
}

// FAST helpers: write straight to the database (no bcrypt, no HTTP round trips)
export async function makeUser(name, email) {
  const user = await User.create({ name, email, passwordHash: 'not-a-real-hash' });
  return { id: user.id, email: user.email, accessToken: signAccessToken(user) };
}

export async function makeOrg(owner, name = 'Acme') {
  const org = await Organization.create({
    name,
    slug: makeSlug(name),
    createdBy: owner.id,
  });
  await Membership.create({ orgId: org._id, userId: owner.id, role: 'owner' });
  return org.id;
}
