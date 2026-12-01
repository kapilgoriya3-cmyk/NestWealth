const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret';

const app = require('../server');
const authController = require('../controllers/authController');
const User = require('../models/User');
const { verifyToken } = require('../utils/jwt');

let server;
let baseUrl;

const postJson = (path, body) =>
  new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const req = http.request(
      new URL(path, baseUrl),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let data = '';
        res.on('data', (c) => {
          data += c;
        });
        res.on('end', () => {
          resolve({ status: res.statusCode, body: JSON.parse(data) });
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });

test.before(
  () =>
    new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    })
);

test.after(
  () =>
    new Promise((resolve) => {
      authController._setGoogleVerifier(null);
      if (server) server.close(resolve);
      else resolve();
    })
);

test('Google auth enforces issuer, audience, expiration, and verified email', async () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';

  try {
    // Wrong issuer
    authController._setGoogleVerifier(async () => ({
      sub: 'g-sub-1',
      iss: 'https://evil.example.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'alice@example.com',
      email_verified: true,
    }));
    const badIss = await postJson('/api/auth/google', { credential: 'tok' });
    assert.equal(badIss.status, 401);

    // Wrong audience
    authController._setGoogleVerifier(async () => ({
      sub: 'g-sub-1',
      iss: 'https://accounts.google.com',
      aud: 'other-client.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'alice@example.com',
      email_verified: true,
    }));
    const badAud = await postJson('/api/auth/google', { credential: 'tok' });
    assert.equal(badAud.status, 401);

    // Expired token
    authController._setGoogleVerifier(async () => ({
      sub: 'g-sub-1',
      iss: 'https://accounts.google.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) - 10,
      email: 'alice@example.com',
      email_verified: true,
    }));
    const expired = await postJson('/api/auth/google', { credential: 'tok' });
    assert.equal(expired.status, 401);

    // Unverified email
    authController._setGoogleVerifier(async () => ({
      sub: 'g-sub-1',
      iss: 'https://accounts.google.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'alice@example.com',
      email_verified: false,
    }));
    const unverified = await postJson('/api/auth/google', { credential: 'tok' });
    assert.equal(unverified.status, 401);
  } finally {
    authController._setGoogleVerifier(null);
    if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevClientId;
  }
});

test('Google registration, existing Google login, email collision block, and role=user enforcement', async () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;
  const origFindOne = User.findOne;
  const origCreate = User.create;

  process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';

  const store = [
    {
      _id: 'local-admin-id',
      name: 'Local Admin',
      email: 'admin@example.com',
      role: 'admin',
      status: 'Active',
      authProvider: 'local',
      hasPassword: true,
      currency: 'INR',
      preferences: { currency: 'INR', emailNotifications: true, weeklyDigest: true, budgetAlerts: true },
      save: async () => {},
    },
  ];

  User.findOne = async (query) => {
    if (query.googleId) return store.find((u) => u.googleId === query.googleId) || null;
    if (query.email) return store.find((u) => u.email === query.email) || null;
    return null;
  };

  User.create = async (doc) => {
    const created = {
      ...doc,
      _id: 'google-user-' + (store.length + 1),
      createdAt: new Date(),
      updatedAt: new Date(),
      save: async () => {},
    };
    store.push(created);
    return created;
  };

  try {
    // 1. New Google registration (even if browser tries to send role: 'admin')
    authController._setGoogleVerifier(async () => ({
      sub: 'google-sub-999',
      iss: 'https://accounts.google.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'newgoogle@example.com',
      email_verified: true,
      name: 'New Google User',
      picture: 'https://example.com/pic.png',
    }));

    const regRes = await postJson('/api/auth/google', {
      credential: 'valid-token',
      role: 'admin',
    });
    assert.equal(regRes.status, 200);
    assert.equal(regRes.body.success, true);
    assert.equal(regRes.body.user.role, 'user');
    assert.equal(regRes.body.user.authProvider, 'google');
    assert.equal(regRes.body.user.hasPassword, false);
    assert.equal(verifyToken(regRes.body.token).id, regRes.body.user.id);

    // 2. Existing Google user login (matched by `sub`)
    const loginRes = await postJson('/api/auth/google', { credential: 'valid-token' });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.user.id, regRes.body.user.id);
    assert.equal(store.length, 2);

    // 3. Existing local email/password (admin) account collision must NOT auto-link or grant access
    authController._setGoogleVerifier(async () => ({
      sub: 'google-sub-attacker',
      iss: 'https://accounts.google.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'admin@example.com',
      email_verified: true,
      name: 'Spoofed Admin',
    }));

    const collisionRes = await postJson('/api/auth/google', { credential: 'valid-token' });
    assert.equal(collisionRes.status, 409);
    assert.equal(collisionRes.body.success, false);
    assert.equal(store[0].googleId, undefined);
  } finally {
    User.findOne = origFindOne;
    User.create = origCreate;
    authController._setGoogleVerifier(null);
    if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevClientId;
  }
});
