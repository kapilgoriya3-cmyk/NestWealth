const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret';

const app = require('../server');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { generateToken } = require('../utils/jwt');

let server;
let baseUrl;

const USER_A = new mongoose.Types.ObjectId().toString();
const USER_B = new mongoose.Types.ObjectId().toString();

const request = (method, path, token = null) =>
  new Promise((resolve, reject) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    const req = http.request(new URL(path, baseUrl), { method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        let body = data;
        try {
          body = JSON.parse(data);
        } catch {}
        resolve({ status: res.statusCode, body });
      });
    });
    req.on('error', reject);
    req.end();
  });

const withInMemoryStore = async (initialDocs, fn) => {
  const store = initialDocs.map((d) => ({
    ...d,
    _id: d._id || new mongoose.Types.ObjectId().toString(),
    createdAt: d.createdAt || new Date(),
  }));

  const origUserFindById = User.findById;
  const origFind = Notification.find;
  const origCountDocuments = Notification.countDocuments;
  const origFindById = Notification.findById;
  const origUpdateMany = Notification.updateMany;

  const wrapDoc = (doc) => ({
    ...doc,
    save: async function save() {
      const idx = store.findIndex((item) => String(item._id) === String(doc._id));
      if (idx !== -1) {
        store[idx] = {
          ...store[idx],
          read: this.read,
          readAt: this.readAt,
        };
      }
      return this;
    },
    deleteOne: async function deleteOne() {
      const idx = store.findIndex((item) => String(item._id) === String(doc._id));
      if (idx !== -1) {
        store.splice(idx, 1);
        return { deletedCount: 1 };
      }
      return { deletedCount: 0 };
    },
  });

  const matchesFilter = (doc, filter = {}) => {
    if (filter.userId !== undefined && String(doc.userId) !== String(filter.userId)) return false;
    if (filter.read !== undefined && doc.read !== filter.read) return false;
    if (filter.type !== undefined && doc.type !== filter.type) return false;
    return true;
  };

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

  Notification.find = (filter = {}) => {
    let rows = store.filter((doc) => matchesFilter(doc, filter));
    const query = {
      sort: (sortObj = {}) => {
        if (sortObj.createdAt === -1) {
          rows = [...rows].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        }
        return query;
      },
      skip: (n = 0) => {
        rows = rows.slice(n);
        return query;
      },
      limit: async (n = 15) => rows.slice(0, n),
    };
    return query;
  };

  Notification.countDocuments = async (filter = {}) =>
    store.filter((doc) => matchesFilter(doc, filter)).length;

  Notification.findById = async (id) => {
    const found = store.find((doc) => String(doc._id) === String(id));
    return found ? wrapDoc(found) : null;
  };

  Notification.updateMany = async (filter = {}, update = {}) => {
    let modifiedCount = 0;
    const patch = update.$set || {};
    for (const doc of store) {
      if (matchesFilter(doc, filter)) {
        Object.assign(doc, patch);
        modifiedCount += 1;
      }
    }
    return { modifiedCount };
  };

  try {
    await fn({
      store,
      tokenA: generateToken(USER_A),
      tokenB: generateToken(USER_B),
    });
  } finally {
    User.findById = origUserFindById;
    Notification.find = origFind;
    Notification.countDocuments = origCountDocuments;
    Notification.findById = origFindById;
    Notification.updateMany = origUpdateMany;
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
      if (server) server.close(resolve);
      else resolve();
    })
);

test('Notification endpoints reject unauthenticated requests with 401', async () => {
  const sampleId = new mongoose.Types.ObjectId().toString();
  const routes = [
    ['GET', '/api/notifications'],
    ['GET', '/api/notifications/unread-count'],
    ['PATCH', '/api/notifications/read-all'],
    ['PATCH', `/api/notifications/${sampleId}/read`],
    ['DELETE', `/api/notifications/${sampleId}`],
  ];

  for (const [method, path] of routes) {
    const res = await request(method, path);
    assert.equal(res.status, 401, `Expected 401 for ${method} ${path}`);
    assert.equal(res.body.success, false);
  }
});

test('GET /api/notifications supports user scoping, category/unread filters, and pagination', async () => {
  const now = Date.now();
  const docs = [
    {
      _id: new mongoose.Types.ObjectId().toString(),
      userId: USER_A,
      title: 'Planner deadline',
      message: 'Finish Q4 savings review',
      type: 'planner',
      read: false,
      actionUrl: '/planner',
      createdAt: new Date(now - 1000),
    },
    {
      _id: new mongoose.Types.ObjectId().toString(),
      userId: USER_A,
      title: 'Budget alert',
      message: 'Food & Dining reached 90%',
      type: 'budget',
      read: false,
      actionUrl: '/budgets',
      createdAt: new Date(now - 2000),
    },
    {
      _id: new mongoose.Types.ObjectId().toString(),
      userId: USER_A,
      title: 'Goal milestone',
      message: 'Emergency Fund crossed 75%',
      type: 'savings',
      read: true,
      readAt: new Date(now - 500),
      actionUrl: '/goals',
      createdAt: new Date(now - 3000),
    },
    {
      _id: new mongoose.Types.ObjectId().toString(),
      userId: USER_B,
      title: 'Private notification for B',
      message: 'Should never appear for user A',
      type: 'system',
      read: false,
      actionUrl: '/',
      createdAt: new Date(now - 500),
    },
  ];

  await withInMemoryStore(docs, async ({ tokenA, tokenB }) => {
    // Paginated listing for User A (excludes User B's document)
    const page1 = await request('GET', '/api/notifications?page=1&limit=2', tokenA);
    assert.equal(page1.status, 200);
    assert.equal(page1.body.success, true);
    assert.equal(page1.body.unreadCount, 2);
    assert.equal(page1.body.data.length, 2);
    assert.equal(page1.body.data[0].title, 'Planner deadline');
    assert.equal(page1.body.data[1].title, 'Budget alert');
    assert.deepEqual(page1.body.pagination, {
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPrevPage: false,
    });

    const page2 = await request('GET', '/api/notifications?page=2&limit=2', tokenA);
    assert.equal(page2.status, 200);
    assert.equal(page2.body.data.length, 1);
    assert.equal(page2.body.data[0].title, 'Goal milestone');
    assert.equal(page2.body.pagination.hasNextPage, false);
    assert.equal(page2.body.pagination.hasPrevPage, true);

    // Filter by unread
    const unreadRes = await request('GET', '/api/notifications?category=unread', tokenA);
    assert.equal(unreadRes.status, 200);
    assert.equal(unreadRes.body.data.length, 2);
    assert.ok(unreadRes.body.data.every((item) => item.read === false));

    // Filter by category (savings)
    const savingsRes = await request('GET', '/api/notifications?category=savings', tokenA);
    assert.equal(savingsRes.status, 200);
    assert.equal(savingsRes.body.data.length, 1);
    assert.equal(savingsRes.body.data[0].type, 'savings');

    // Invalid category filter -> 400
    const badFilter = await request('GET', '/api/notifications?category=invalid_cat', tokenA);
    assert.equal(badFilter.status, 400);
    assert.equal(badFilter.body.success, false);

    // User B unread count is independent
    const unreadB = await request('GET', '/api/notifications/unread-count', tokenB);
    assert.equal(unreadB.status, 200);
    assert.equal(unreadB.body.unreadCount, 1);
  });
});

test('Notification ownership enforcement, read/unread transitions, mark-all, and deletion update unread counts', async () => {
  const n1Id = new mongoose.Types.ObjectId().toString();
  const n2Id = new mongoose.Types.ObjectId().toString();
  const n3Id = new mongoose.Types.ObjectId().toString();
  const bId = new mongoose.Types.ObjectId().toString();

  const docs = [
    {
      _id: n1Id,
      userId: USER_A,
      title: 'Task due today',
      message: 'Review monthly budget',
      type: 'planner',
      read: false,
      actionUrl: '/planner',
    },
    {
      _id: n2Id,
      userId: USER_A,
      title: 'Large expense logged',
      message: '₹4,500 spent on Rent',
      type: 'transactions',
      read: false,
      actionUrl: '/transactions',
    },
    {
      _id: n3Id,
      userId: USER_A,
      title: 'Welcome',
      message: 'System ready',
      type: 'system',
      read: true,
      actionUrl: '/',
    },
    {
      _id: bId,
      userId: USER_B,
      title: 'User B secret notification',
      message: 'Private',
      type: 'system',
      read: false,
      actionUrl: '/',
    },
  ];

  await withInMemoryStore(docs, async ({ store, tokenA, tokenB }) => {
    // Initial unread count for A
    const count0 = await request('GET', '/api/notifications/unread-count', tokenA);
    assert.equal(count0.status, 200);
    assert.equal(count0.body.unreadCount, 2);

    // Invalid ObjectId -> 400
    const badId = await request('PATCH', '/api/notifications/not-an-id/read', tokenA);
    assert.equal(badId.status, 400);

    // Non-existent ObjectId -> 404
    const missingId = new mongoose.Types.ObjectId().toString();
    const notFound = await request('DELETE', `/api/notifications/${missingId}`, tokenA);
    assert.equal(notFound.status, 404);

    // Cross-user ownership block (User B cannot read or delete User A's notification)
    const crossRead = await request('PATCH', `/api/notifications/${n1Id}/read`, tokenB);
    assert.equal(crossRead.status, 403);
    const crossDelete = await request('DELETE', `/api/notifications/${n1Id}`, tokenB);
    assert.equal(crossDelete.status, 403);

    // Verify n1 is still unread in store
    assert.equal(store.find((d) => d._id === n1Id).read, false);

    // User A marks n1 as read -> unreadCount drops from 2 to 1
    const readOne = await request('PATCH', `/api/notifications/${n1Id}/read`, tokenA);
    assert.equal(readOne.status, 200);
    assert.equal(readOne.body.data.read, true);
    assert.ok(readOne.body.data.readAt);
    assert.equal(readOne.body.unreadCount, 1);

    // Deleting an unread notification (n2) reduces unreadCount from 1 to 0
    const delUnread = await request('DELETE', `/api/notifications/${n2Id}`, tokenA);
    assert.equal(delUnread.status, 200);
    assert.equal(delUnread.body.unreadCount, 0);
    assert.equal(store.some((d) => d._id === n2Id), false);

    // Add another unread item for A and verify mark-all-read leaves User B untouched
    store.push({
      _id: new mongoose.Types.ObjectId().toString(),
      userId: USER_A,
      title: 'Another alert',
      message: 'Check goal target',
      type: 'savings',
      read: false,
      actionUrl: '/goals',
      createdAt: new Date(),
    });

    const markAllA = await request('PATCH', '/api/notifications/read-all', tokenA);
    assert.equal(markAllA.status, 200);
    assert.equal(markAllA.body.modifiedCount, 1);
    assert.equal(markAllA.body.unreadCount, 0);

    // User B's notification must still be unread
    const countB = await request('GET', '/api/notifications/unread-count', tokenB);
    assert.equal(countB.status, 200);
    assert.equal(countB.body.unreadCount, 1);
  });
});
