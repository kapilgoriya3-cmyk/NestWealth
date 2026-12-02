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

test('Google auth enforces issuer, audience, expiration, and verified email without linking unverified emails', async () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;
  const origFindOne = User.findOne;
  process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';

  const localUser = {
    _id: 'local-user-unverified-test',
    name: 'Alice Local',
    email: 'alice@example.com',
    password: 'hashed_pw_value',
    role: 'user',
    status: 'Active',
    authProvider: 'local',
    hasPassword: true,
  };

  User.findOne = async (query) => {
    if (query.email === 'alice@example.com') return localUser;
    return null;
  };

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

    // Unverified email must NEVER link to existing local account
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
    assert.equal(localUser.googleId, undefined);
  } finally {
    User.findOne = origFindOne;
    authController._setGoogleVerifier(null);
    if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevClientId;
  }
});

test('Google auth supports new registration, secure account linking, post-link Google & password login, data preservation, and conflict rejection', async () => {
  const prevClientId = process.env.GOOGLE_CLIENT_ID;
  const origFindOne = User.findOne;
  const origFindOneAndUpdate = User.findOneAndUpdate;
  const origCreate = User.create;

  process.env.GOOGLE_CLIENT_ID = 'client-123.apps.googleusercontent.com';

  const existingLocalUserId = '507f1f77bcf86cd799439011';
  const store = [
    {
      _id: existingLocalUserId,
      name: 'Existing Saver',
      email: 'saver@example.com',
      password: 'stored_bcrypt_hash_value',
      plainPasswordForTest: 'MySecurePass!1',
      role: 'user',
      status: 'Active',
      authProvider: 'local',
      hasPassword: true,
      currency: 'INR',
      avatar: '',
      preferences: { currency: 'INR', emailNotifications: true, weeklyDigest: true, budgetAlerts: true },
      matchPassword: async function matchPassword(pw) {
        return pw === this.plainPasswordForTest;
      },
      save: async () => {},
    },
  ];

  // Existing financial/planner/notification data owned by existingLocalUserId
  const userOwnedRecords = [
    { kind: 'transaction', userId: existingLocalUserId, amount: 5000 },
    { kind: 'goal', userId: existingLocalUserId, name: 'Emergency Fund' },
    { kind: 'habit', userId: existingLocalUserId, name: 'Track Daily Expenses' },
    { kind: 'notification', userId: existingLocalUserId, title: 'Goal Alert' },
  ];

  const wrapQueryResult = (doc) => ({
    select: async () => doc,
    then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
  });

  User.findOne = (query = {}) => {
    let found = null;
    if (query.googleId) {
      found = store.find((u) => u.googleId === query.googleId) || null;
    } else if (query.email) {
      found = store.find((u) => u.email === query.email) || null;
    }
    return wrapQueryResult(found);
  };

  User.findOneAndUpdate = async (filter = {}, update = {}) => {
    const doc = store.find((u) => {
      if (filter._id && String(u._id) !== String(filter._id)) return false;
      if (Array.isArray(filter.$or)) {
        const matchesGoogleConstraint = filter.$or.some((cond) => {
          if (cond.googleId?.$exists === false) return u.googleId === undefined;
          if (cond.googleId === null) return u.googleId === null;
          return cond.googleId === u.googleId;
        });
        if (!matchesGoogleConstraint) return false;
      }
      return true;
    });
    if (!doc) return null;

    if (update.$set?.googleId) {
      const duplicateOnOther = store.find(
        (u) => String(u._id) !== String(doc._id) && u.googleId === update.$set.googleId
      );
      if (duplicateOnOther) {
        const dupErr = new Error('E11000 duplicate key error collection: users index: googleId_1');
        dupErr.code = 11000;
        throw dupErr;
      }
    }

    if (update.$set) {
      Object.assign(doc, update.$set);
    }
    return doc;
  };

  User.create = async (doc) => {
    if (doc.googleId && store.some((u) => u.googleId === doc.googleId)) {
      const dupErr = new Error('E11000 duplicate key error on googleId');
      dupErr.code = 11000;
      throw dupErr;
    }
    if (store.some((u) => u.email === doc.email)) {
      const dupErr = new Error('E11000 duplicate key error on email');
      dupErr.code = 11000;
      throw dupErr;
    }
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
    // 1. New Google registration (forces role: 'user' even if client payload sends role: 'admin')
    authController._setGoogleVerifier(async () => ({
      sub: 'google-sub-new-user',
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
      email: 'spoofed@example.com',
      googleId: 'spoofed-sub',
    });
    assert.equal(regRes.status, 200);
    assert.equal(regRes.body.success, true);
    assert.equal(regRes.body.user.email, 'newgoogle@example.com');
    assert.equal(regRes.body.user.role, 'user');
    assert.equal(regRes.body.user.authProvider, 'google');
    assert.equal(regRes.body.user.hasPassword, false);
    assert.equal(verifyToken(regRes.body.token).id, regRes.body.user.id);
    assert.equal(store.length, 2);

    // 2. Existing email/password account links securely via verified, case-normalized email
    authController._setGoogleVerifier(async () => ({
      sub: 'google-sub-linked-saver',
      iss: 'https://accounts.google.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'Saver@Example.com',
      email_verified: true,
      name: 'Saver Google Name',
      picture: 'https://example.com/saver-avatar.png',
    }));

    const linkRes = await postJson('/api/auth/google', {
      credential: 'valid-token-for-saver',
      email: 'attacker@example.com', // untrusted body field must be ignored
    });
    assert.equal(linkRes.status, 200);
    assert.equal(linkRes.body.success, true);
    assert.equal(linkRes.body.user.id, existingLocalUserId);
    assert.equal(verifyToken(linkRes.body.token).id, existingLocalUserId);
    assert.equal(store.length, 2); // No duplicate user created
    assert.equal(store[0].googleId, 'google-sub-linked-saver');
    assert.equal(store[0].password, 'stored_bcrypt_hash_value'); // Password hash preserved
    assert.equal(store[0].hasPassword, true);
    assert.equal(store[0].avatar, 'https://example.com/saver-avatar.png');
    assert.equal(
      userOwnedRecords.every((r) => r.userId === linkRes.body.user.id),
      true
    );

    // 3. Subsequent Google login for linked user authenticates into same account
    const postLinkGoogleRes = await postJson('/api/auth/google', {
      credential: 'valid-token-for-saver-again',
    });
    assert.equal(postLinkGoogleRes.status, 200);
    assert.equal(postLinkGoogleRes.body.user.id, existingLocalUserId);
    assert.equal(verifyToken(postLinkGoogleRes.body.token).id, existingLocalUserId);
    assert.equal(store.length, 2);

    // 4. Normal email/password login continues working after linking
    const passwordLoginRes = await postJson('/api/auth/login', {
      email: 'saver@example.com',
      password: 'MySecurePass!1',
    });
    assert.equal(passwordLoginRes.status, 200);
    assert.equal(passwordLoginRes.body.success, true);
    assert.equal(passwordLoginRes.body.user.id, existingLocalUserId);
    assert.equal(verifyToken(passwordLoginRes.body.token).id, existingLocalUserId);

    // 5. Reject linking if the email is already linked to a different Google identity
    authController._setGoogleVerifier(async () => ({
      sub: 'google-sub-different-person',
      iss: 'https://accounts.google.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'saver@example.com',
      email_verified: true,
    }));
    const mismatchRes = await postJson('/api/auth/google', { credential: 'mismatch-token' });
    assert.equal(mismatchRes.status, 409);
    assert.equal(mismatchRes.body.success, false);
    assert.equal(store[0].googleId, 'google-sub-linked-saver');

    // 6. Reject duplicate Google identity conflict (E11000 race when linking googleId already held elsewhere)
    store.push({
      _id: 'other-local-id',
      name: 'Second Local User',
      email: 'second@example.com',
      password: 'hash2',
      role: 'user',
      status: 'Active',
      authProvider: 'local',
      hasPassword: true,
      save: async () => {},
    });
    const origFind = User.findOne;
    User.findOne = (query = {}) => {
      // Simulate findOne({ googleId }) missing during a concurrent race, while findOne({ email }) matches second@example.com
      if (query.email === 'second@example.com') {
        return wrapQueryResult(store[2]);
      }
      return wrapQueryResult(null);
    };
    authController._setGoogleVerifier(async () => ({
      sub: 'google-sub-linked-saver', // already belongs to store[0]
      iss: 'https://accounts.google.com',
      aud: 'client-123.apps.googleusercontent.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      email: 'second@example.com',
      email_verified: true,
    }));
    const dupRaceRes = await postJson('/api/auth/google', { credential: 'dup-race-token' });
    assert.equal(dupRaceRes.status, 409);
    assert.equal(dupRaceRes.body.success, false);
    assert.equal(store[2].googleId, undefined);
    User.findOne = origFind;
  } finally {
    User.findOne = origFindOne;
    User.findOneAndUpdate = origFindOneAndUpdate;
    User.create = origCreate;
    authController._setGoogleVerifier(null);
    if (prevClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = prevClientId;
  }
});
