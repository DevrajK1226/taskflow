import request from 'supertest';
import app from '../src/app.js';
import Membership from '../src/models/Membership.js';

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
