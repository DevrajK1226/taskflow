import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import { validUser, signupAndLogin } from './helpers.js';

describe('GET /api/health', () => {
  it('reports the API and database status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.db).toBe('connected');
  });
});

describe('unknown routes', () => {
  it('returns a JSON 404', async () => {
    const res = await request(app).get('/api/nothing');
    expect(res.status).toBe(404);
    expect(res.body.error.message).toMatch(/Route not found/);
  });
});

describe('POST /api/auth/signup', () => {
  it('creates a user and never returns the password hash', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send(validUser({ email: 'Test@Example.com' }));

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('test@example.com');
    expect(res.body.user.name).toBe('Test User');
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('stores a bcrypt hash, not the password', async () => {
    await request(app).post('/api/auth/signup').send(validUser());

    const saved = await User.findOne({ email: 'test@example.com' }).select('+passwordHash');
    expect(saved.passwordHash).not.toBe('Passw0rd123');
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$/);
  });

  it('rejects a duplicate email, even in a different case', async () => {
    await request(app).post('/api/auth/signup').send(validUser());
    const res = await request(app)
      .post('/api/auth/signup')
      .send(validUser({ email: 'TEST@Example.com' }));

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Email is already registered');
  });

  it('lets only one of two simultaneous signups succeed', async () => {
    const [a, b] = await Promise.all([
      request(app).post('/api/auth/signup').send(validUser()),
      request(app).post('/api/auth/signup').send(validUser()),
    ]);

    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await User.countDocuments({ email: 'test@example.com' })).toBe(1);
  });

  it('rejects invalid input with a list of field errors', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ name: 'A', email: 'not-an-email', password: 'short' });

    expect(res.status).toBe(400);
    expect(res.body.error.message).toBe('Validation failed');
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it.each([
    ['too short', 'Ab1'],
    ['missing a number', 'OnlyLetters'],
    ['missing a letter', '12345678'],
    ['too long', 'Ab1'.repeat(30)],
  ])('rejects a password that is %s', async (_label, password) => {
    const res = await request(app).post('/api/auth/signup').send(validUser({ password }));
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain('password');
  });

  it('ignores unexpected fields such as role', async () => {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ ...validUser(), role: 'admin', isAdmin: true });

    expect(res.status).toBe(201);
    expect(res.body.user).not.toHaveProperty('role');
    expect(res.body.user).not.toHaveProperty('isAdmin');
  });
});

describe('POST /api/auth/login', () => {
  it('returns the user and both tokens', async () => {
    const { accessToken, refreshToken, user } = await signupAndLogin();

    expect(typeof accessToken).toBe('string');
    expect(typeof refreshToken).toBe('string');
    expect(user.email).toBe('test@example.com');
  });

  it('does not return the password hash', async () => {
    const { credentials } = await signupAndLogin();
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password });

    expect(res.status).toBe(200);
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('treats the email case-insensitively', async () => {
    await request(app).post('/api/auth/signup').send(validUser({ email: 'Mixed@Example.com' }));
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'MIXED@EXAMPLE.COM', password: 'Passw0rd123' });

    expect(res.status).toBe(200);
  });

  it('gives the same 401 for a wrong password and an unknown email', async () => {
    await request(app).post('/api/auth/signup').send(validUser());

    const wrongPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: 'test@example.com', password: 'WrongPass1' });
    const unknownEmail = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: 'Passw0rd123' });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body.error.message).toBe('Invalid email or password');
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('rejects a missing password', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'test@example.com' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/auth/me', () => {
  it('returns the user for a valid access token', async () => {
    const { accessToken } = await signupAndLogin();
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('test@example.com');
  });

  it('rejects a request with no token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Authentication required');
  });

  it('rejects a garbage token', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer garbage');
    expect(res.status).toBe(401);
    expect(res.body.error.message).toBe('Invalid or expired token');
  });

  it('rejects a refresh token used as an access token', async () => {
    const { refreshToken } = await signupAndLogin();
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${refreshToken}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/auth/refresh', () => {
  it('issues a new access token that works', async () => {
    const { refreshToken } = await signupAndLogin();

    const refreshed = await request(app).post('/api/auth/refresh').send({ refreshToken });
    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.accessToken).toBe('string');

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('rejects an access token used as a refresh token', async () => {
    const { accessToken } = await signupAndLogin();
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: accessToken });
    expect(res.status).toBe(401);
  });

  it('rejects a garbage refresh token', async () => {
    const res = await request(app).post('/api/auth/refresh').send({ refreshToken: 'garbage' });
    expect(res.status).toBe(401);
  });
});
