const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret';

const app = require('../server');
const User = require('../models/User');

let server;
let baseUrl;

const request = (method, path, body = null) =>
  new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl);
    const req = http.request(
      url,
      {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : {},
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let json = null;
          try {
            json = JSON.parse(data);
          } catch {}
          resolve({ status: res.statusCode, headers: res.headers, body: json, raw: data });
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });

test.before(
  () =>
    new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    })
);

test.after(
  () =>
    new Promise((resolve) => {
      if (server) server.close(resolve);
      else resolve();
    })
);

test('GET /api/health returns online status and security headers', async () => {
  const res = await request('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'online');
  assert.equal(res.body.service, 'NestWealth API');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-frame-options'], 'DENY');
});

test('Protected endpoints reject unauthenticated requests with 401', async () => {
  const endpoints = [
    ['GET', '/api/transactions'],
    ['GET', '/api/budgets'],
    ['GET', '/api/feedback/mine'],
    ['GET', '/api/admin/users'],
    ['GET', '/api/planner/overview'],
    ['GET', '/api/planner/tasks'],
    ['GET', '/api/planner/goals'],
    ['DELETE', '/api/settings/account'],
  ];

  for (const [method, path] of endpoints) {
    const res = await request(method, path);
    assert.equal(res.status, 401, `Expected 401 for ${method} ${path}`);
    assert.equal(res.body.success, false);
  }
});

test('Auth validation rejects missing or invalid input with 400', async () => {
  const loginRes = await request('POST', '/api/auth/login', { email: '' });
  assert.equal(loginRes.status, 400);

  const registerRes = await request('POST', '/api/auth/register', {
    name: 'Test',
    email: 'test@example.com',
    password: '123',
  });
  assert.equal(registerRes.status, 400);

  const resetRes = await request('POST', '/api/auth/reset-password', {
    token: 'abc',
    newPassword: '123',
  });
  assert.equal(resetRes.status, 400);
});

test('POST /api/auth/google validates configuration and credential payload', async () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;
  try {
    delete process.env.GOOGLE_CLIENT_ID;
    const unconfigured = await request('POST', '/api/auth/google', { credential: 'abc' });
    assert.equal(unconfigured.status, 503);

    process.env.GOOGLE_CLIENT_ID = 'test-client-id.apps.googleusercontent.com';
    const missingCred = await request('POST', '/api/auth/google', {});
    assert.equal(missingCred.status, 400);

    const invalidCred = await request('POST', '/api/auth/google', { credential: 'not.a.valid.jwt' });
    assert.equal(invalidCred.status, 401);
  } finally {
    if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevClientId;
  }
});

test('Unknown route returns 404 JSON', async () => {
  const res = await request('GET', '/api/nonexistent-endpoint');
  assert.equal(res.status, 404);
  assert.equal(res.body.success, false);
});

test('Normal registration and login succeed while demo-only auth endpoint returns 404', async () => {
  const demoEndpointRes = await request('POST', '/api/auth/demo', {});
  assert.equal(demoEndpointRes.status, 404);

  const origFindOne = User.findOne;
  const origCreate = User.create;
  const createdUsers = [];

  User.findOne = (query) => {
    const found = createdUsers.find((u) => u.email === query.email) || null;
    const result = found
      ? {
          ...found,
          matchPassword: async (pw) => pw === found.password,
        }
      : null;
    return {
      select: async () => result,
      then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
    };
  };

  User.create = async (doc) => {
    const saved = {
      _id: '507f1f77bcf86cd799439011',
      id: '507f1f77bcf86cd799439011',
      ...doc,
    };
    createdUsers.push(saved);
    return saved;
  };

  try {
    const regRes = await request('POST', '/api/auth/register', {
      name: 'Standard User',
      email: 'standard@example.com',
      password: 'Password!23',
    });
    assert.equal(regRes.status, 201);
    assert.equal(regRes.body.success, true);
    assert.ok(regRes.body.token);
    assert.equal(regRes.body.user.role, 'user');

    const badLogin = await request('POST', '/api/auth/login', {
      email: 'standard@example.com',
      password: 'WrongPassword',
    });
    assert.equal(badLogin.status, 401);

    const okLogin = await request('POST', '/api/auth/login', {
      email: 'standard@example.com',
      password: 'Password!23',
    });
    assert.equal(okLogin.status, 200);
    assert.equal(okLogin.body.success, true);
    assert.ok(okLogin.body.token);
    assert.equal(okLogin.body.user.email, 'standard@example.com');
  } finally {
    User.findOne = origFindOne;
    User.create = origCreate;
  }
});
