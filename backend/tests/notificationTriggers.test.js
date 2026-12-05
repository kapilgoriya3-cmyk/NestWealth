const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const webpush = require('web-push');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret';

const app = require('../server');
const User = require('../models/User');
const Notification = require('../models/Notification');
const PushSubscription = require('../models/PushSubscription');
const PlannerTask = require('../models/PlannerTask');
const MonthlyGoal = require('../models/MonthlyGoal');
const WeeklyMilestone = require('../models/WeeklyMilestone');
const SavingsGoal = require('../models/SavingsGoal');
const Budget = require('../models/Budget');
const Transaction = require('../models/Transaction');
const Habit = require('../models/Habit');
const Feedback = require('../models/Feedback');

const pushService = require('../services/pushService');
const { dispatchUserNotification } = require('../services/notificationDispatcher');
const { processDuePlannerReminders } = require('../services/plannerReminderWorker');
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

const withMockEnv = async (
  {
    users = [],
    subscriptions = [],
    notifications = [],
    tasks = [],
    goals = [],
    budgets = [],
    transactions = [],
    sendImpl = null,
    notificationCreateImpl = null,
  } = {},
  fn
) => {
  const prevVapid = {
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
  };
  process.env.VAPID_PUBLIC_KEY = TEST_VAPID.publicKey;
  process.env.VAPID_PRIVATE_KEY = TEST_VAPID.privateKey;
  process.env.VAPID_SUBJECT = 'mailto:support@nestwealth.app';
  pushService.resetVapidCacheForTests();

  const deliveredPushes = [];
  pushService.setPushClientForTests({
    setVapidDetails: () => {},
    sendNotification: async (sub, payload) => {
      if (sendImpl) return sendImpl(sub, JSON.parse(payload), deliveredPushes);
      deliveredPushes.push({ endpoint: sub.endpoint, payload: JSON.parse(payload) });
      return { statusCode: 201 };
    },
  });

  const store = {
    users: users.map((u) => ({
      role: 'user',
      status: 'Active',
      currency: 'INR',
      preferences: {
        currency: 'INR',
        emailNotifications: true,
        weeklyDigest: true,
        budgetAlerts: true,
        pushPlannerReminders: true,
        pushSavingsGoals: true,
        pushBudgetAlerts: true,
        pushTransactions: true,
      },
      ...u,
      id: String(u._id),
    })),
    subscriptions: subscriptions.map((s) => ({
      isActive: true,
      failureCount: 0,
      keys: { p256dh: 'B'.repeat(40), auth: 'A'.repeat(16) },
      ...s,
      _id: s._id || new mongoose.Types.ObjectId().toString(),
    })),
    notifications: notifications.map((n) => ({
      _id: n._id || new mongoose.Types.ObjectId().toString(),
      ...n,
    })),
    tasks: tasks.map((t) => ({ _id: t._id || new mongoose.Types.ObjectId().toString(), ...t })),
    goals: goals.map((g) => ({ _id: g._id || new mongoose.Types.ObjectId().toString(), ...g })),
    budgets: budgets.map((b) => ({ _id: b._id || new mongoose.Types.ObjectId().toString(), ...b })),
    transactions: transactions.map((tx) => ({
      _id: tx._id || new mongoose.Types.ObjectId().toString(),
      ...tx,
    })),
  };

  const patches = [];
  const patch = (obj, prop, impl) => {
    patches.push([obj, prop, obj[prop]]);
    obj[prop] = impl;
  };

  const wrapMutable = (arr, row) => ({
    ...row,
    toObject() {
      const copy = { ...this };
      delete copy.toObject;
      delete copy.save;
      delete copy.deleteOne;
      return copy;
    },
    async save() {
      const idx = arr.findIndex((item) => String(item._id) === String(this._id));
      const clean = this.toObject();
      if (idx !== -1) arr[idx] = clean;
      return wrapMutable(arr, clean);
    },
    async deleteOne() {
      const idx = arr.findIndex((item) => String(item._id) === String(this._id));
      if (idx !== -1) arr.splice(idx, 1);
      return { deletedCount: 1 };
    },
  });

  patch(User, 'findById', (id) => {
    const found = store.users.find((u) => String(u._id) === String(id)) || null;
    const res = found ? { ...found, id: String(found._id) } : null;
    return {
      select: async () => res,
      then: (resolve, reject) => Promise.resolve(res).then(resolve, reject),
    };
  });

  patch(Notification, 'create', async (payload) => {
    if (notificationCreateImpl) {
      return notificationCreateImpl(payload, store.notifications);
    }
    if (
      payload.dedupeKey &&
      store.notifications.some((n) => n.dedupeKey && n.dedupeKey === payload.dedupeKey)
    ) {
      const err = new Error('E11000 duplicate key');
      err.code = 11000;
      throw err;
    }
    const created = {
      _id: new mongoose.Types.ObjectId().toString(),
      read: false,
      readAt: null,
      createdAt: new Date(),
      ...payload,
    };
    store.notifications.push(created);
    return created;
  });

  patch(PushSubscription, 'find', async (filter = {}) =>
    store.subscriptions.filter(
      (s) =>
        (filter.userId === undefined || String(s.userId) === String(filter.userId)) &&
        (filter.isActive === undefined || s.isActive === filter.isActive)
    )
  );
  patch(PushSubscription, 'updateOne', async () => ({ modifiedCount: 1 }));
  patch(PushSubscription, 'deleteOne', async (filter = {}) => {
    const idx = store.subscriptions.findIndex((s) => String(s._id) === String(filter._id));
    if (idx !== -1) store.subscriptions.splice(idx, 1);
    return { deletedCount: idx !== -1 ? 1 : 0 };
  });

  patch(SavingsGoal, 'findById', async (id) => {
    const found = store.goals.find((g) => String(g._id) === String(id));
    return found ? wrapMutable(store.goals, found) : null;
  });

  patch(Budget, 'find', async (filter = {}) =>
    store.budgets.filter(
      (b) =>
        (filter.user === undefined || String(b.user) === String(filter.user)) &&
        (filter.month === undefined || Number(b.month) === Number(filter.month)) &&
        (filter.year === undefined || Number(b.year) === Number(filter.year))
    )
  );
  patch(Budget, 'findOneAndUpdate', async (filter, update) => {
    const existingIdx = store.budgets.findIndex(
      (b) =>
        String(b.user) === String(filter.user) &&
        String(b.category).toLowerCase() === String(filter.category).toLowerCase() &&
        Number(b.month) === Number(filter.month) &&
        Number(b.year) === Number(filter.year)
    );
    if (existingIdx !== -1) {
      store.budgets[existingIdx] = {
        ...store.budgets[existingIdx],
        ...(update.$set || {}),
        updatedAt: new Date(),
      };
      return store.budgets[existingIdx];
    }
    const created = {
      _id: new mongoose.Types.ObjectId().toString(),
      ...filter,
      ...(update.$set || {}),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    store.budgets.push(created);
    return created;
  });

  patch(Transaction, 'create', async (payload) => {
    const created = {
      _id: new mongoose.Types.ObjectId().toString(),
      createdAt: new Date(),
      ...payload,
    };
    store.transactions.push(created);
    return created;
  });
  patch(Transaction, 'find', async (filter = {}) =>
    store.transactions.filter((tx) => {
      if (filter.user !== undefined && String(tx.user) !== String(filter.user)) return false;
      if (filter.type !== undefined && tx.type !== filter.type) return false;
      if (filter.date) {
        const t = new Date(tx.date).getTime();
        if (filter.date.$gte && t < new Date(filter.date.$gte).getTime()) return false;
        if (filter.date.$lte && t > new Date(filter.date.$lte).getTime()) return false;
      }
      return true;
    })
  );
  patch(Transaction, 'findById', async (id) => {
    const found = store.transactions.find((t) => String(t._id) === String(id));
    return found ? wrapMutable(store.transactions, found) : null;
  });

  patch(PlannerTask, 'findOneAndUpdate', async (filter, update) => {
    const found = store.tasks.find(
      (t) =>
        t.reminderEnabled &&
        t.reminderSentAt == null &&
        new Date(t.reminderAt) <= new Date(filter.reminderAt.$lte) &&
        !filter.status.$nin.includes(t.status)
    );
    if (!found) return null;
    Object.assign(found, update.$set);
    return { ...found };
  });
  patch(PlannerTask, 'updateOne', async (filter, update) => {
    const found = store.tasks.find((t) => String(t._id) === String(filter._id));
    if (found && update.$set) Object.assign(found, update.$set);
    return { modifiedCount: found ? 1 : 0 };
  });
  patch(MonthlyGoal, 'findOneAndUpdate', async () => null);
  patch(WeeklyMilestone, 'findOneAndUpdate', async () => null);

  try {
    await fn({
      store,
      deliveredPushes,
      tokenA: generateToken(USER_A),
      tokenB: generateToken(USER_B),
    });
  } finally {
    for (let i = patches.length - 1; i >= 0; i -= 1) {
      const [obj, prop, orig] = patches[i];
      obj[prop] = orig;
    }
    pushService.setPushClientForTests(null);
    for (const [k, v] of Object.entries(prevVapid)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    pushService.resetVapidCacheForTests();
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

test('Shared notificationDispatcher creates notifications, enforces preferences & status, deduplicates pushes, and isolates failures', async () => {
  await withMockEnv(
    {
      users: [
        {
          _id: USER_A,
          preferences: {
            pushPlannerReminders: true,
            pushSavingsGoals: false,
            pushBudgetAlerts: true,
            pushTransactions: true,
          },
        },
        {
          _id: USER_B,
          status: 'Inactive',
        },
      ],
      subscriptions: [
        { userId: USER_A, endpoint: 'https://fcm.googleapis.com/fcm/send/a' },
        { userId: USER_B, endpoint: 'https://fcm.googleapis.com/fcm/send/b' },
      ],
    },
    async ({ store, deliveredPushes }) => {
      // Enabled category sends in-app + Web Push mapping message -> body
      const enabledRes = await dispatchUserNotification({
        userId: USER_A,
        title: 'Task Due',
        message: 'Pay electricity bill today.',
        type: 'planner',
        actionUrl: '/planner?tab=tasks',
        dedupeKey: 'planner:task-1',
      });
      assert.equal(enabledRes.created, true);
      assert.equal(enabledRes.pushSent, true);
      assert.equal(store.notifications.length, 1);
      assert.equal(deliveredPushes.length, 1);
      assert.equal(deliveredPushes[0].payload.body, 'Pay electricity bill today.');
      assert.equal(deliveredPushes[0].payload.data.actionUrl, '/planner?tab=tasks');

      // Duplicate dedupeKey skips both creation and push
      const dupRes = await dispatchUserNotification({
        userId: USER_A,
        title: 'Task Due',
        message: 'Pay electricity bill today.',
        type: 'planner',
        actionUrl: '/planner?tab=tasks',
        dedupeKey: 'planner:task-1',
      });
      assert.equal(dupRes.created, false);
      assert.equal(dupRes.deduplicated, true);
      assert.equal(dupRes.pushSent, false);
      assert.equal(deliveredPushes.length, 1);

      // Disabled preference still stores in-app notification, skips Web Push
      const disabledPrefRes = await dispatchUserNotification({
        userId: USER_A,
        title: 'Goal 50%',
        message: 'Halfway reached.',
        type: 'savings',
        actionUrl: '/goals',
        dedupeKey: 'savings:g1:milestone:50',
      });
      assert.equal(disabledPrefRes.created, true);
      assert.equal(disabledPrefRes.pushSent, false);
      assert.equal(disabledPrefRes.pushSkippedReason, 'preference_disabled');
      assert.equal(store.notifications.length, 2);
      assert.equal(deliveredPushes.length, 1);

      // Inactive account keeps in-app record only, skips Web Push
      const inactiveRes = await dispatchUserNotification({
        userId: USER_B,
        title: 'Inactive Account Check',
        message: 'Should not push.',
        type: 'planner',
        dedupeKey: 'planner:inactive-b',
      });
      assert.equal(inactiveRes.created, true);
      assert.equal(inactiveRes.pushSent, false);
      assert.equal(inactiveRes.pushSkippedReason, 'inactive_account');
      assert.equal(deliveredPushes.length, 1);
    }
  );

  // Push gateway failure & Notification DB failure are isolated cleanly
  await withMockEnv(
    {
      users: [{ _id: USER_A }],
      subscriptions: [{ userId: USER_A, endpoint: 'https://fcm.googleapis.com/fcm/send/a' }],
      sendImpl: async () => {
        throw new Error('Push gateway down');
      },
    },
    async ({ store }) => {
      const res = await dispatchUserNotification({
        userId: USER_A,
        title: 'Resilient Test',
        message: 'DB succeeds even if push fails',
        type: 'transactions',
        dedupeKey: 'tx:resilient',
      });
      assert.equal(res.created, true);
      assert.equal(res.pushSent, false);
      assert.equal(store.notifications.length, 1);
    }
  );

  await withMockEnv(
    {
      users: [{ _id: USER_A }],
      notificationCreateImpl: async () => {
        throw new Error('Mongo write outage');
      },
    },
    async () => {
      const res = await dispatchUserNotification({
        userId: USER_A,
        title: 'DB Outage Test',
        message: 'Should not throw',
        type: 'budget',
        dedupeKey: 'budget:outage',
      });
      assert.equal(res.created, false);
      assert.ok(res.dbError);
      assert.equal(res.pushSent, false);
    }
  );
});

test('Planner reminder worker pushes newly created notifications, skips duplicates, and stamps reminderSentAt even when push fails', async () => {
  const now = new Date('2026-12-03T10:00:00.000Z');
  const taskId = new mongoose.Types.ObjectId().toString();

  await withMockEnv(
    {
      users: [{ _id: USER_A }],
      subscriptions: [{ userId: USER_A, endpoint: 'https://fcm.googleapis.com/fcm/send/phone' }],
      tasks: [
        {
          _id: taskId,
          user: USER_A,
          title: 'Review SIP',
          dateKey: '2026-12-03',
          category: 'Finance',
          status: 'Pending',
          reminderEnabled: true,
          reminderTime: '09:00',
          reminderTimezone: 'UTC',
          reminderAt: new Date('2026-12-03T09:00:00.000Z'),
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
      ],
      sendImpl: async (sub, payload, list) => {
        if (list.length === 0) {
          list.push({ endpoint: sub.endpoint, payload });
          return { statusCode: 201 };
        }
        throw new Error('Gateway failed on second task');
      },
    },
    async ({ store, deliveredPushes }) => {
      const res1 = await processDuePlannerReminders({ now });
      assert.equal(res1.tasks.created, 1);
      assert.equal(deliveredPushes.length, 1);
      assert.equal(deliveredPushes[0].payload.data.actionUrl, '/planner?tab=tasks&date=2026-12-03');
      assert.ok(store.tasks[0].reminderSentAt);

      // Re-running with reset reminderSentAt hits 11000 duplicate key -> NO duplicate push
      store.tasks[0].reminderSentAt = null;
      const dupRun = await processDuePlannerReminders({ now });
      assert.equal(dupRun.tasks.duplicatesSkipped, 1);
      assert.equal(deliveredPushes.length, 1);
      assert.ok(store.tasks[0].reminderSentAt);

      // Even if push completely fails on a brand-new task, reminderSentAt is still updated
      store.tasks.push({
        _id: new mongoose.Types.ObjectId().toString(),
        user: USER_A,
        title: 'Task 2',
        dateKey: '2026-12-03',
        category: 'Personal',
        status: 'Pending',
        reminderEnabled: true,
        reminderTime: '09:30',
        reminderTimezone: 'UTC',
        reminderAt: new Date('2026-12-03T09:30:00.000Z'),
        reminderSentAt: null,
        reminderProcessingAt: null,
      });
      const res2 = await processDuePlannerReminders({ now });
      assert.equal(res2.tasks.created, 1);
      assert.ok(store.tasks[1].reminderSentAt);
    }
  );
});

test('Savings goals trigger 50%, 75%, and 100% completion notifications without duplicates or uncrossed spam', async () => {
  const goalId = new mongoose.Types.ObjectId().toString();

  await withMockEnv(
    {
      users: [{ _id: USER_A }, { _id: USER_B, preferences: { pushSavingsGoals: false } }],
      subscriptions: [
        { userId: USER_A, endpoint: 'https://fcm.googleapis.com/fcm/send/a' },
        { userId: USER_B, endpoint: 'https://fcm.googleapis.com/fcm/send/b' },
      ],
      goals: [
        {
          _id: goalId,
          user: USER_A,
          name: 'Emergency Fund',
          targetAmount: 10000,
          savedAmount: 2000,
          targetDate: new Date('2027-01-01'),
          isCompleted: false,
        },
      ],
    },
    async ({ store, deliveredPushes, tokenA, tokenB }) => {
      // Ordinary deposit below 50% (20% -> 40%): NO notification
      const dep1 = await request('PATCH', `/api/goals/${goalId}/add-money`, {
        token: tokenA,
        body: { amount: 2000, recordTransaction: true },
      });
      assert.equal(dep1.status, 200);
      assert.equal(store.transactions.length, 1);
      assert.equal(store.notifications.length, 0);

      // Crosses 50% (40% -> 55%)
      const dep2 = await request('PATCH', `/api/goals/${goalId}/add-money`, {
        token: tokenA,
        body: { amount: 1500 },
      });
      assert.equal(dep2.status, 200);
      assert.equal(store.notifications.length, 1);
      assert.equal(store.notifications[0].dedupeKey, `savings:${goalId}:milestone:50`);
      assert.equal(store.notifications[0].type, 'savings');
      assert.equal(store.notifications[0].actionUrl, '/goals');
      assert.equal(deliveredPushes.length, 1);

      // Uncrossed deposit (55% -> 65%) or editing name does not trigger notification
      const editName = await request('PUT', `/api/goals/${goalId}`, {
        token: tokenA,
        body: { name: 'Primary Emergency Fund' },
      });
      assert.equal(editName.status, 200);
      assert.equal(store.notifications.length, 1);

      // Crosses 75% (55% -> 80%)
      const dep3 = await request('PATCH', `/api/goals/${goalId}/add-money`, {
        token: tokenA,
        body: { amount: 2500 },
      });
      assert.equal(dep3.status, 200);
      assert.equal(store.notifications.length, 2);
      assert.equal(store.notifications[1].dedupeKey, `savings:${goalId}:milestone:75`);
      assert.equal(deliveredPushes.length, 2);

      // Reaches 100% completion via updateGoal (80% -> 100%)
      const completeRes = await request('PUT', `/api/goals/${goalId}`, {
        token: tokenA,
        body: { savedAmount: 10000 },
      });
      assert.equal(completeRes.status, 200);
      assert.equal(store.notifications.length, 3);
      assert.equal(store.notifications[2].dedupeKey, `savings:${goalId}:completed`);
      assert.equal(deliveredPushes.length, 3);

      // Reducing savedAmount and re-crossing 50% never creates duplicate 50% milestone
      await request('PUT', `/api/goals/${goalId}`, {
        token: tokenA,
        body: { savedAmount: 4000, isCompleted: false },
      });
      await request('PATCH', `/api/goals/${goalId}/add-money`, {
        token: tokenA,
        body: { amount: 1500 },
      });
      assert.equal(store.notifications.length, 3);
      assert.equal(deliveredPushes.length, 3);

      // User B with pushSavingsGoals: false gets in-app notification only
      const goalBId = new mongoose.Types.ObjectId().toString();
      store.goals.push({
        _id: goalBId,
        user: USER_B,
        name: 'Laptop Fund',
        targetAmount: 1000,
        savedAmount: 400,
        targetDate: new Date('2027-01-01'),
        isCompleted: false,
      });
      await request('PATCH', `/api/goals/${goalBId}/add-money`, {
        token: tokenB,
        body: { amount: 200 },
      });
      assert.equal(store.notifications.length, 4);
      assert.equal(deliveredPushes.length, 3);
    }
  );
});

test('Budgets and Transactions emit scoped notifications, enforce preferences, evaluate limits case-insensitively, and avoid update/delete spam', async () => {
  const budgetId = new mongoose.Types.ObjectId().toString();

  await withMockEnv(
    {
      users: [
        {
          _id: USER_A,
          currency: 'INR',
          preferences: {
            budgetAlerts: true,
            pushBudgetAlerts: true,
            pushTransactions: true,
          },
        },
        {
          _id: USER_B,
          currency: 'USD',
          preferences: {
            budgetAlerts: true,
            pushBudgetAlerts: false,
            pushTransactions: false,
          },
        },
      ],
      subscriptions: [
        { userId: USER_A, endpoint: 'https://fcm.googleapis.com/fcm/send/a' },
        { userId: USER_B, endpoint: 'https://fcm.googleapis.com/fcm/send/b' },
      ],
      budgets: [
        {
          _id: budgetId,
          user: USER_A,
          category: 'Food & Dining',
          monthlyLimit: 1000,
          month: 12,
          year: 2026,
        },
      ],
      transactions: [
        // Prior month expense must NOT count toward December 2026
        {
          user: USER_A,
          type: 'expense',
          source: 'Old Dinner',
          category: 'Food & Dining',
          amount: 950,
          date: new Date('2026-11-15T12:00:00.000Z'),
        },
      ],
    },
    async ({ store, deliveredPushes, tokenA, tokenB }) => {
      // 1. Income creation notification
      const incRes = await request('POST', '/api/transactions', {
        token: tokenA,
        body: {
          type: 'income',
          source: 'Freelance Client',
          category: 'Online Work',
          amount: 5000,
          date: '2026-12-05T12:00:00.000Z',
        },
      });
      assert.equal(incRes.status, 201);
      assert.equal(store.notifications.length, 1);
      assert.equal(store.notifications[0].type, 'transactions');
      assert.equal(store.notifications[0].actionUrl, '/transactions');
      assert.match(store.notifications[0].message, /₹5,000/);

      // 2. Expense pushing Food & Dining to 85% (case-insensitive category match)
      const exp1 = await request('POST', '/api/transactions', {
        token: tokenA,
        body: {
          type: 'expense',
          source: 'Groceries',
          category: 'food & dining',
          amount: 850,
          date: '2026-12-06T12:00:00.000Z',
        },
      });
      assert.equal(exp1.status, 201);
      // Created: expense notification + budget 80% warning
      assert.equal(store.notifications.length, 3);
      const warn80 = store.notifications.find((n) => n.type === 'budget');
      assert.equal(warn80.dedupeKey, `budget:${budgetId}:2026-12:warning_80`);
      assert.equal(warn80.actionUrl, '/budgets');

      // 3. Subsequent expense keeping it at 90% must NOT repeat warning_80
      const exp2 = await request('POST', '/api/transactions', {
        token: tokenA,
        body: {
          type: 'expense',
          source: 'Coffee',
          category: 'Food & Dining',
          amount: 50,
          date: '2026-12-07T12:00:00.000Z',
        },
      });
      assert.equal(exp2.status, 201);
      assert.equal(store.notifications.filter((n) => n.type === 'budget').length, 1);

      // 4. Updating that expense to 250 pushes total to 110% -> exceeded_100 WITHOUT transaction update notification
      const notifCountBeforeEdit = store.notifications.length;
      const updRes = await request('PUT', `/api/transactions/${exp2.body.data._id}`, {
        token: tokenA,
        body: { amount: 250 },
      });
      assert.equal(updRes.status, 200);
      assert.equal(store.notifications.length, notifCountBeforeEdit + 1);
      const latestNotif = store.notifications[store.notifications.length - 1];
      assert.equal(latestNotif.type, 'budget');
      assert.equal(latestNotif.dedupeKey, `budget:${budgetId}:2026-12:exceeded_100`);

      // 5. Deleting a transaction creates zero notifications
      const countBeforeDel = store.notifications.length;
      const delRes = await request('DELETE', `/api/transactions/${exp2.body.data._id}`, {
        token: tokenA,
      });
      assert.equal(delRes.status, 200);
      assert.equal(store.notifications.length, countBeforeDel);

      // 6. Lowering an existing budget limit in createOrUpdateBudget re-evaluates threshold
      store.budgets.push({
        _id: new mongoose.Types.ObjectId().toString(),
        user: USER_A,
        category: 'Transport',
        monthlyLimit: 1000,
        month: 12,
        year: 2026,
      });
      await request('POST', '/api/transactions', {
        token: tokenA,
        body: {
          type: 'expense',
          source: 'Metro Pass',
          category: 'Transport',
          amount: 450,
          date: '2026-12-08T12:00:00.000Z',
        },
      });
      const countBeforeLower = store.notifications.length;
      const lowerRes = await request('POST', '/api/budgets', {
        token: tokenA,
        body: { category: 'Transport', monthlyLimit: 500, month: 12, year: 2026 },
      });
      assert.equal(lowerRes.status, 201);
      assert.equal(store.notifications.length, countBeforeLower + 1);
      assert.equal(store.notifications[store.notifications.length - 1].type, 'budget');

      // 7. User B with pushTransactions: false receives in-app notification without push
      const pushesBeforeB = deliveredPushes.length;
      const userBTx = await request('POST', '/api/transactions', {
        token: tokenB,
        body: {
          type: 'income',
          source: 'Dividend',
          category: 'Investment',
          amount: 200,
          date: '2026-12-08T12:00:00.000Z',
        },
      });
      assert.equal(userBTx.status, 201);
      assert.equal(deliveredPushes.length, pushesBeforeB);
    }
  );
});

test('deleteAccount removes Notification and PushSubscription records owned by the user', async () => {
  const patches = [];
  const patch = (obj, prop, impl) => {
    patches.push([obj, prop, obj[prop]]);
    obj[prop] = impl;
  };

  const deletionCalls = [];
  const makeDeleteSpy = (label) => async (query) => {
    deletionCalls.push({ label, query });
    return { deletedCount: 1 };
  };

  const mockUserDoc = {
    _id: USER_A,
    id: USER_A,
    email: 'alpha@example.com',
    password: '',
    role: 'user',
    status: 'Active',
    async deleteOne() {
      deletionCalls.push({ label: 'User', query: { _id: USER_A } });
    },
  };

  patch(User, 'findById', () => ({
    select: async () => mockUserDoc,
    then: (resolve, reject) => Promise.resolve(mockUserDoc).then(resolve, reject),
  }));
  patch(Transaction, 'deleteMany', makeDeleteSpy('Transaction'));
  patch(Habit, 'deleteMany', makeDeleteSpy('Habit'));
  patch(SavingsGoal, 'deleteMany', makeDeleteSpy('SavingsGoal'));
  patch(Budget, 'deleteMany', makeDeleteSpy('Budget'));
  patch(Feedback, 'deleteMany', makeDeleteSpy('Feedback'));
  patch(PlannerTask, 'deleteMany', makeDeleteSpy('PlannerTask'));
  patch(MonthlyGoal, 'deleteMany', makeDeleteSpy('MonthlyGoal'));
  patch(WeeklyMilestone, 'deleteMany', makeDeleteSpy('WeeklyMilestone'));
  patch(Notification, 'deleteMany', makeDeleteSpy('Notification'));
  patch(PushSubscription, 'deleteMany', makeDeleteSpy('PushSubscription'));

  try {
    const res = await request('POST', '/api/settings/account/delete', {
      token: generateToken(USER_A),
      body: { confirmEmail: 'alpha@example.com' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const notifCall = deletionCalls.find((c) => c.label === 'Notification');
    const pushCall = deletionCalls.find((c) => c.label === 'PushSubscription');
    assert.ok(notifCall, 'Notification.deleteMany should be called');
    assert.equal(String(notifCall.query.userId), USER_A);
    assert.ok(pushCall, 'PushSubscription.deleteMany should be called');
    assert.equal(String(pushCall.query.userId), USER_A);
  } finally {
    for (let i = patches.length - 1; i >= 0; i -= 1) {
      const [obj, prop, orig] = patches[i];
      obj[prop] = orig;
    }
  }
});

test('dispatchUserNotification safely truncates oversized title and message within schema limits', async () => {
  await withMockEnv(
    {
      users: [{ _id: USER_A }],
      subscriptions: [{ userId: USER_A, endpoint: 'https://fcm.googleapis.com/fcm/send/a' }],
    },
    async ({ store, deliveredPushes }) => {
      const longTitle = 'A'.repeat(200);
      const longMessage = 'B'.repeat(700);
      const res = await dispatchUserNotification({
        userId: USER_A,
        title: longTitle,
        message: longMessage,
        type: 'savings',
        actionUrl: '/goals',
        dedupeKey: 'savings:long-test',
      });

      assert.equal(res.created, true);
      assert.equal(res.pushSent, true);
      assert.equal(store.notifications[0].title.length, 140);
      assert.equal(store.notifications[0].message.length, 500);
      assert.equal(deliveredPushes[0].payload.title.length, 140);
      assert.equal(deliveredPushes[0].payload.body.length, 500);
    }
  );
});

test('POST /api/notifications/process-reminders verifies CRON_SECRET, runs due reminder push when PWA is closed, and blocks duplicates', async () => {
  const prevCronSecret = process.env.CRON_SECRET;
  const requestWithHeaders = (method, path, headersObj = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        new URL(path, baseUrl),
        { method, headers: headersObj },
        (res) => {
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
        }
      );
      req.on('error', reject);
      req.end();
    });

  try {
    // Missing CRON_SECRET fails closed with 503
    delete process.env.CRON_SECRET;
    const unconfiguredRes = await requestWithHeaders('POST', '/api/notifications/process-reminders');
    assert.equal(unconfiguredRes.status, 503);

    // Configured secret rejects missing or invalid x-cron-secret with 401
    process.env.CRON_SECRET = 'super_secret_cron_token_123';
    const missingSecretRes = await requestWithHeaders('POST', '/api/notifications/process-reminders');
    assert.equal(missingSecretRes.status, 401);

    const wrongSecretRes = await requestWithHeaders('POST', '/api/notifications/process-reminders', {
      'x-cron-secret': 'wrong_token',
    });
    assert.equal(wrongSecretRes.status, 401);

    // Valid secret triggers reminder sweep for due task even when PWA is closed & delivers push
    await withMockEnv(
      {
        users: [{ _id: USER_A }],
        subscriptions: [{ userId: USER_A, endpoint: 'https://fcm.googleapis.com/fcm/send/android-closed' }],
        tasks: [
          {
            _id: new mongoose.Types.ObjectId().toString(),
            user: USER_A,
            title: 'Evening Rent Check',
            dateKey: '2026-12-01',
            category: 'Finance',
            status: 'Pending',
            reminderEnabled: true,
            reminderTime: '09:00',
            reminderTimezone: 'UTC',
            reminderAt: new Date(Date.now() - 60 * 1000),
            reminderSentAt: null,
            reminderProcessingAt: null,
          },
        ],
      },
      async ({ store, deliveredPushes }) => {
        const okRes = await requestWithHeaders('POST', '/api/notifications/process-reminders', {
          'x-cron-secret': 'super_secret_cron_token_123',
        });
        assert.equal(okRes.status, 200);
        assert.equal(okRes.body.success, true);
        assert.equal(okRes.body.summary.tasks.created, 1);
        assert.equal(store.notifications.length, 1);
        assert.equal(deliveredPushes.length, 1);
        assert.match(deliveredPushes[0].payload.title, /Evening Rent Check/);

        // Repeat cron ping must NOT create duplicate notification or duplicate push
        const secondRes = await requestWithHeaders('POST', '/api/notifications/process-reminders', {
          'x-cron-secret': 'super_secret_cron_token_123',
        });
        assert.equal(secondRes.status, 200);
        assert.equal(secondRes.body.summary.totalCreated, 0);
        assert.equal(deliveredPushes.length, 1);
      }
    );
  } finally {
    if (prevCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCronSecret;
  }
});

