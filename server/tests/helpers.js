import request from 'supertest';
import app from '../src/app.js';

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
