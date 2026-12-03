const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const webpush = require('web-push');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret';

const app = require('../server');
const PushSubscription = require('../models/PushSubscription');
const User = require('../models/User');
const pushService = require('../services/pushService');
const { generateToken } = require('../utils/jwt');

let server;
let baseUrl;

const USER_A = new mongoose.Types.ObjectId().toString();
const USER_B = new mongoose.Types.ObjectId().toString();
const TEST_VAPID = webpush.generateVAPIDKeys();

const request = (method, path, { token = null, body = undefined } = {}) =>
  new Promise((resolve, reject) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    let serialized;
    if (body !== undefined) {
      serialized = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(serialized);
    }

    const req = http.request(new URL(path, baseUrl), { method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        let parsed = data;
        try {
          parsed = JSON.parse(data);
        } catch {}
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    req.on('error', reject);
    if (serialized) req.write(serialized);
    req.end();
  });

const withPushEnv = async (envOverrides, fn) => {
  const prev = {
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
  };

  for (const [key, val] of Object.entries(envOverrides)) {
    if (val === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = val;
    }
  }
  pushService.resetVapidCacheForTests();

  try {
    await fn();
  } finally {
    for (const [key, val] of Object.entries(prev)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
    pushService.resetVapidCacheForTests();
  }
};

const withInMemoryPushStore = async (initialDocs, fn) => {
  const store = initialDocs.map((d) => ({
    isActive: true,
    failureCount: 0,
    lastSuccessAt: null,
    userAgent: '',
    ...d,
    _id: d._id || new mongoose.Types.ObjectId().toString(),
    createdAt: d.createdAt || new Date(),
    updatedAt: d.updatedAt || new Date(),
  }));

  const origUserFindById = User.findById;
  const origFindOne = PushSubscription.findOne;
  const origFind = PushSubscription.find;
  const origCreate = PushSubscription.create;
  const origUpdateOne = PushSubscription.updateOne;
  const origDeleteOne = PushSubscription.deleteOne;

  const matches = (doc, filter = {}) => {
    if (filter._id !== undefined && String(doc._id) !== String(filter._id)) return false;
    if (filter.userId !== undefined && String(doc.userId) !== String(filter.userId)) return false;
    if (filter.endpoint !== undefined && doc.endpoint !== filter.endpoint) return false;
    if (filter.isActive !== undefined && doc.isActive !== filter.isActive) return false;
    return true;
  };

  const wrapDoc = (doc) => ({
    ...doc,
    save: async function save() {
      const idx = store.findIndex((item) => String(item._id) === String(doc._id));
      if (idx !== -1) {
        store[idx] = {
          ...store[idx],
          keys: this.keys,
          userAgent: this.userAgent,
          isActive: this.isActive,
          failureCount: this.failureCount,
          lastSuccessAt: this.lastSuccessAt,
          updatedAt: new Date(),
        };
      }
      return this;
    },
  });

  User.findById = (id) => ({
    select: async () => ({
      _id: String(id),
      id: String(id),
      name: String(id) === USER_A ? 'User Alpha' : 'User Beta',
      email: String(id) === USER_A ? 'alpha@example.com' : 'beta@example.com',
      role: 'user',
      status: 'Active',
    }),
  });

  PushSubscription.findOne = async (filter = {}) => {
    const found = store.find((doc) => matches(doc, filter));
    return found ? wrapDoc(found) : null;
  };

  PushSubscription.find = async (filter = {}) =>
    store.filter((doc) => matches(doc, filter)).map((d) => ({ ...d }));

  PushSubscription.create = async (payload) => {
    if (store.some((d) => d.endpoint === payload.endpoint)) {
      const err = new Error('Duplicate key');
      err.code = 11000;
      throw err;
    }
    const created = {
      isActive: true,
      failureCount: 0,
      lastSuccessAt: null,
      userAgent: '',
      ...payload,
      _id: new mongoose.Types.ObjectId().toString(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    store.push(created);
    return created;
  };

  PushSubscription.updateOne = async (filter = {}, update = {}) => {
    const doc = store.find((d) => matches(d, filter));
    if (!doc) return { modifiedCount: 0 };
    if (update.$set) Object.assign(doc, update.$set);
    if (update.$inc) {
      for (const [k, v] of Object.entries(update.$inc)) {
        doc[k] = (doc[k] || 0) + v;
      }
    }
    doc.updatedAt = new Date();
    return { modifiedCount: 1 };
  };

  PushSubscription.deleteOne = async (filter = {}) => {
    const idx = store.findIndex((d) => matches(d, filter));
    if (idx === -1) return { deletedCount: 0 };
    store.splice(idx, 1);
    return { deletedCount: 1 };
  };

  try {
    await fn({
      store,
      tokenA: generateToken(USER_A),
      tokenB: generateToken(USER_B),
    });
  } finally {
    User.findById = origUserFindById;
    PushSubscription.findOne = origFindOne;
    PushSubscription.find = origFind;
    PushSubscription.create = origCreate;
    PushSubscription.updateOne = origUpdateOne;
    PushSubscription.deleteOne = origDeleteOne;
  }
};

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
      server.close(resolve);
    })
);

test('Push endpoints reject unauthenticated requests with 401', async () => {
  const endpoints = [
    ['GET', '/api/notifications/push/vapid-public-key'],
    ['POST', '/api/notifications/push/subscribe'],
    ['DELETE', '/api/notifications/push/unsubscribe'],
    ['GET', '/api/notifications/push/status'],
    ['POST', '/api/notifications/push/test'],
  ];

  for (const [method, endpoint] of endpoints) {
    const res = await request(method, endpoint);
    assert.equal(res.status, 401, `${method} ${endpoint} should require auth`);
    assert.equal(res.body.success, false);
  }
});

test('Push subscription validates payloads, rejects spoofed userId, handles duplicate endpoints, and supports multiple devices', async () => {
  await withInMemoryPushStore([], async ({ store, tokenA, tokenB }) => {
    // Invalid payloads
    const badMissingEndpoint = await request('POST', '/api/notifications/push/subscribe', {
      token: tokenA,
      body: { keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) } },
    });
    assert.equal(badMissingEndpoint.status, 400);

    const badHttpEndpoint = await request('POST', '/api/notifications/push/subscribe', {
      token: tokenA,
      body: {
        endpoint: 'http://insecure.example.com/push/1',
        keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) },
      },
    });
    assert.equal(badHttpEndpoint.status, 400);

    const badKeys = await request('POST', '/api/notifications/push/subscribe', {
      token: tokenA,
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/device-bad',
        keys: { p256dh: 'short', auth: '' },
      },
    });
    assert.equal(badKeys.status, 400);

    // Valid registration binds to authenticated userId (ignores body.userId spoof)
    const regPhone = await request('POST', '/api/notifications/push/subscribe', {
      token: tokenA,
      body: {
        userId: USER_B,
        endpoint: 'https://fcm.googleapis.com/fcm/send/phone-1',
        keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) },
        userAgent: 'Android Chrome PWA',
      },
    });
    assert.equal(regPhone.status, 201);
    assert.equal(regPhone.body.success, true);
    assert.equal(store.length, 1);
    assert.equal(store[0].userId, USER_A);
    assert.equal(regPhone.body.data.keys, undefined);
    assert.equal(regPhone.body.data.endpoint, undefined);

    // Duplicate endpoint for same user updates instead of duplicating
    const duplicateSameUser = await request('POST', '/api/notifications/push/subscribe', {
      token: tokenA,
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/phone-1',
        keys: { p256dh: 'C'.repeat(40), auth: 'D'.repeat(16) },
        userAgent: 'Android Chrome PWA v2',
      },
    });
    assert.equal(duplicateSameUser.status, 200);
    assert.equal(store.length, 1);
    assert.equal(store[0].keys.p256dh, 'C'.repeat(40));

    // Another user cannot overwrite/claim existing endpoint
    const conflictOtherUser = await request('POST', '/api/notifications/push/subscribe', {
      token: tokenB,
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/phone-1',
        keys: { p256dh: 'E'.repeat(40), auth: 'F'.repeat(16) },
      },
    });
    assert.equal(conflictOtherUser.status, 409);

    // Second device for User A
    const regTablet = await request('POST', '/api/notifications/push/subscribe', {
      token: tokenA,
      body: {
        endpoint: 'https://fcm.googleapis.com/fcm/send/tablet-2',
        keys: { p256dh: 'G'.repeat(40), auth: 'H'.repeat(16) },
        userAgent: 'Android Tablet Chrome',
      },
    });
    assert.equal(regTablet.status, 201);
    assert.equal(store.length, 2);

    // Status exposes device count & metadata without secrets
    await withPushEnv(
      {
        VAPID_PUBLIC_KEY: TEST_VAPID.publicKey,
        VAPID_PRIVATE_KEY: TEST_VAPID.privateKey,
        VAPID_SUBJECT: 'mailto:support@nestwealth.app',
      },
      async () => {
        const statusRes = await request('GET', '/api/notifications/push/status', { token: tokenA });
        assert.equal(statusRes.status, 200);
        assert.equal(statusRes.body.configured, true);
        assert.equal(statusRes.body.subscribed, true);
        assert.equal(statusRes.body.deviceCount, 2);
        assert.equal(statusRes.body.devices.length, 2);
        assert.equal(statusRes.body.devices[0].keys, undefined);
        assert.equal(statusRes.body.devices[0].endpoint, undefined);
        assert.equal(statusRes.body.privateKey, undefined);

        const keyRes = await request('GET', '/api/notifications/push/vapid-public-key', {
          token: tokenA,
        });
        assert.equal(keyRes.status, 200);
        assert.equal(keyRes.body.publicKey, TEST_VAPID.publicKey);
        assert.equal(JSON.stringify(keyRes.body).includes(TEST_VAPID.privateKey), false);
      }
    );
  });
});

test('Unsubscribe enforces ownership strictly across users', async () => {
  const endpointA = 'https://fcm.googleapis.com/fcm/send/user-a-phone';
  await withInMemoryPushStore(
    [
      {
        userId: USER_A,
        endpoint: endpointA,
        keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) },
      },
    ],
    async ({ store, tokenA, tokenB }) => {
      const missingRes = await request('DELETE', '/api/notifications/push/unsubscribe', {
        token: tokenA,
        body: {},
      });
      assert.equal(missingRes.status, 400);

      const notFoundRes = await request('DELETE', '/api/notifications/push/unsubscribe', {
        token: tokenA,
        body: { endpoint: 'https://fcm.googleapis.com/fcm/send/nonexistent' },
      });
      assert.equal(notFoundRes.status, 404);

      // User B blocked from deleting User A's device
      const forbiddenRes = await request('DELETE', '/api/notifications/push/unsubscribe', {
        token: tokenB,
        body: { endpoint: endpointA },
      });
      assert.equal(forbiddenRes.status, 403);
      assert.equal(store.length, 1);

      // User A succeeds
      const okRes = await request('DELETE', '/api/notifications/push/unsubscribe', {
        token: tokenA,
        body: { endpoint: endpointA },
      });
      assert.equal(okRes.status, 200);
      assert.equal(store.length, 0);
    }
  );
});

test('Missing VAPID configuration gracefully disables push endpoints and delivery', async () => {
  await withPushEnv(
    {
      VAPID_PUBLIC_KEY: undefined,
      VAPID_PRIVATE_KEY: undefined,
      VAPID_SUBJECT: undefined,
    },
    async () => {
      await withInMemoryPushStore(
        [
          {
            userId: USER_A,
            endpoint: 'https://fcm.googleapis.com/fcm/send/a1',
            keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) },
          },
        ],
        async ({ tokenA }) => {
          const vapidRes = await request('GET', '/api/notifications/push/vapid-public-key', {
            token: tokenA,
          });
          assert.equal(vapidRes.status, 503);
          assert.equal(vapidRes.body.configured, false);

          const statusRes = await request('GET', '/api/notifications/push/status', { token: tokenA });
          assert.equal(statusRes.status, 200);
          assert.equal(statusRes.body.configured, false);

          const testRes = await request('POST', '/api/notifications/push/test', { token: tokenA });
          assert.equal(testRes.status, 503);

          const directDelivery = await pushService.sendPushToUser(USER_A, {
            title: 'Test',
            body: 'Should skip safely',
          });
          assert.deepEqual(directDelivery, {
            configured: false,
            totalDevices: 0,
            sent: 0,
            removed: 0,
            failed: 0,
          });
        }
      );
    }
  );
});

test('Test push endpoint validates payloads, delivers to multiple devices via mocked web-push, and cleans expired 404/410 subscriptions', async () => {
  await withPushEnv(
    {
      VAPID_PUBLIC_KEY: TEST_VAPID.publicKey,
      VAPID_PRIVATE_KEY: TEST_VAPID.privateKey,
      VAPID_SUBJECT: 'mailto:support@nestwealth.app',
    },
    async () => {
      const endpointValid = 'https://fcm.googleapis.com/fcm/send/valid-1';
      const endpointGone = 'https://fcm.googleapis.com/fcm/send/expired-410';
      const endpointNotFound = 'https://fcm.googleapis.com/fcm/send/missing-404';
      const endpointTransient = 'https://fcm.googleapis.com/fcm/send/temp-500';

      const deliveredPayloads = [];

      pushService.setPushClientForTests({
        setVapidDetails: () => {},
        sendNotification: async (sub, payload) => {
          if (sub.endpoint === endpointGone) {
            const err = new Error('Gone');
            err.statusCode = 410;
            throw err;
          }
          if (sub.endpoint === endpointNotFound) {
            const err = new Error('Not Found');
            err.statusCode = 404;
            throw err;
          }
          if (sub.endpoint === endpointTransient) {
            const err = new Error('Upstream error');
            err.statusCode = 502;
            throw err;
          }
          deliveredPayloads.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
          return { statusCode: 201 };
        },
      });

      try {
        await withInMemoryPushStore(
          [
            {
              userId: USER_A,
              endpoint: endpointValid,
              keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) },
              failureCount: 2,
            },
            {
              userId: USER_A,
              endpoint: endpointGone,
              keys: { p256dh: 'C'.repeat(40), auth: 'D'.repeat(16) },
            },
            {
              userId: USER_A,
              endpoint: endpointNotFound,
              keys: { p256dh: 'E'.repeat(40), auth: 'F'.repeat(16) },
            },
            {
              userId: USER_A,
              endpoint: endpointTransient,
              keys: { p256dh: 'G'.repeat(40), auth: 'H'.repeat(16) },
            },
          ],
          async ({ store, tokenA, tokenB }) => {
            // Payload validation
            const badTitle = await request('POST', '/api/notifications/push/test', {
              token: tokenA,
              body: { title: '   ' },
            });
            assert.equal(badTitle.status, 400);

            const badAction = await request('POST', '/api/notifications/push/test', {
              token: tokenA,
              body: { actionUrl: 'https://evil.example.com' },
            });
            assert.equal(badAction.status, 400);

            // User B with zero devices receives 400
            const noDevices = await request('POST', '/api/notifications/push/test', {
              token: tokenB,
            });
            assert.equal(noDevices.status, 400);

            // User A sends test notification: 1 sent, 2 expired cleaned (404 + 410), 1 failed (502)
            const testRes = await request('POST', '/api/notifications/push/test', {
              token: tokenA,
              body: {
                title: 'Budget Alert Test',
                body: 'Testing Android PWA push notification.',
                actionUrl: '/planner',
              },
            });
            assert.equal(testRes.status, 200);
            assert.equal(testRes.body.success, true);
            assert.deepEqual(testRes.body.delivery, {
              configured: true,
              totalDevices: 4,
              sent: 1,
              removed: 2,
              failed: 1,
            });

            // Only valid + transient remain; 410 and 404 were deleted
            assert.equal(store.length, 2);
            const validDoc = store.find((s) => s.endpoint === endpointValid);
            const transientDoc = store.find((s) => s.endpoint === endpointTransient);
            assert.ok(validDoc.lastSuccessAt);
            assert.equal(validDoc.failureCount, 0);
            assert.equal(transientDoc.failureCount, 1);

            assert.equal(deliveredPayloads.length, 1);
            assert.equal(deliveredPayloads[0].payload.title, 'Budget Alert Test');
            assert.equal(deliveredPayloads[0].payload.data.actionUrl, '/planner');
          }
        );
      } finally {
        pushService.setPushClientForTests(null);
      }
    }
  );
});

test('PUT /api/settings/preferences persists all four push preference toggles without overwriting existing preferences', async () => {
  const origUserFindById = User.findById;

  const storedUser = {
    _id: USER_A,
    id: USER_A,
    name: 'User Alpha',
    email: 'alpha@example.com',
    phone: '',
    role: 'user',
    status: 'Active',
    authProvider: 'local',
    hasPassword: true,
    currency: 'INR',
    avatar: '',
    preferences: {
      currency: 'INR',
      emailNotifications: false,
      weeklyDigest: true,
      budgetAlerts: true,
      pushPlannerReminders: true,
      pushSavingsGoals: true,
      pushBudgetAlerts: true,
      pushTransactions: true,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
    async save() {
      this.updatedAt = new Date();
      return this;
    },
  };

  User.findById = (id) => {
    const doc = String(id) === USER_A ? storedUser : null;
    return {
      select: async () => doc,
      then: (resolve, reject) => Promise.resolve(doc).then(resolve, reject),
    };
  };

  try {
    const tokenA = generateToken(USER_A);

    // Toggle 4 push categories independently while keeping emailNotifications/weeklyDigest/budgetAlerts intact
    const updateRes = await request('PUT', '/api/settings/preferences', {
      token: tokenA,
      body: {
        preferences: {
          pushPlannerReminders: false,
          pushSavingsGoals: true,
          pushBudgetAlerts: false,
          pushTransactions: false,
        },
      },
    });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.success, true);

    const savedPrefs = updateRes.body.user.preferences;
    assert.equal(savedPrefs.emailNotifications, false);
    assert.equal(savedPrefs.weeklyDigest, true);
    assert.equal(savedPrefs.budgetAlerts, true);
    assert.equal(savedPrefs.pushPlannerReminders, false);
    assert.equal(savedPrefs.pushSavingsGoals, true);
    assert.equal(savedPrefs.pushBudgetAlerts, false);
    assert.equal(savedPrefs.pushTransactions, false);

    // Simulate page refresh / GET /api/auth/me returning persisted preferences
    const meRes = await request('GET', '/api/auth/me', { token: tokenA });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.preferences.pushPlannerReminders, false);
    assert.equal(meRes.body.user.preferences.pushSavingsGoals, true);
    assert.equal(meRes.body.user.preferences.pushBudgetAlerts, false);
    assert.equal(meRes.body.user.preferences.pushTransactions, false);
    assert.equal(meRes.body.user.preferences.emailNotifications, false);
    assert.equal(meRes.body.user.preferences.budgetAlerts, true);
  } finally {
    User.findById = origUserFindById;
  }
});
