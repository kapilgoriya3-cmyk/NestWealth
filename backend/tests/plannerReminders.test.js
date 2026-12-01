const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret';

const PlannerTask = require('../models/PlannerTask');
const MonthlyGoal = require('../models/MonthlyGoal');
const WeeklyMilestone = require('../models/WeeklyMilestone');
const Notification = require('../models/Notification');
const {
  isValidTimeZone,
  zonedDateTimeToUtc,
  buildReminderFields,
} = require('../utils/plannerReminders');
const {
  processDuePlannerReminders,
  startReminderWorker,
  stopReminderWorker,
} = require('../services/plannerReminderWorker');

const USER_A = new mongoose.Types.ObjectId().toString();
const USER_B = new mongoose.Types.ObjectId().toString();

const matchesCondition = (doc, key, cond) => {
  const val = doc[key];
  if (cond && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
    if ('$ne' in cond && (val === cond.$ne || (cond.$ne === null && val == null))) return false;
    if ('$lte' in cond) {
      if (!val || new Date(val).getTime() > new Date(cond.$lte).getTime()) return false;
    }
    if ('$lt' in cond) {
      if (!val || new Date(val).getTime() >= new Date(cond.$lt).getTime()) return false;
    }
    if ('$nin' in cond && cond.$nin.includes(val)) return false;
    return true;
  }
  return String(val ?? '') === String(cond ?? '');
};

const matchesQuery = (doc, filter = {}) => {
  for (const [key, cond] of Object.entries(filter)) {
    if (key === '$or') {
      const anyMatch = cond.some((subFilter) => matchesQuery(doc, subFilter));
      if (!anyMatch) return false;
    } else if (!matchesCondition(doc, key, cond)) {
      return false;
    }
  }
  return true;
};

const withReminderStores = async ({ tasks = [], goals = [], milestones = [], notifications = [] }, fn) => {
  const stores = {
    tasks: tasks.map((t) => ({ _id: new mongoose.Types.ObjectId().toString(), ...t })),
    goals: goals.map((g) => ({ _id: new mongoose.Types.ObjectId().toString(), ...g })),
    milestones: milestones.map((m) => ({ _id: new mongoose.Types.ObjectId().toString(), ...m })),
    notifications: [...notifications],
  };

  const patches = [];
  const patchMethod = (obj, prop, impl) => {
    patches.push([obj, prop, obj[prop]]);
    obj[prop] = impl;
  };

  const makeModelOps = (arr) => ({
    findOneAndUpdate: async (filter, update, options = {}) => {
      let candidates = arr.filter((doc) => matchesQuery(doc, filter));
      if (options.sort?.reminderAt === 1) {
        candidates = [...candidates].sort((a, b) => new Date(a.reminderAt) - new Date(b.reminderAt));
      }
      const target = candidates[0];
      if (!target) return null;
      if (update.$set) Object.assign(target, update.$set);
      return { ...target };
    },
    updateOne: async (filter, update) => {
      const target = arr.find((doc) => matchesQuery(doc, filter));
      if (!target) return { modifiedCount: 0 };
      if (update.$set) Object.assign(target, update.$set);
      return { modifiedCount: 1 };
    },
  });

  const taskOps = makeModelOps(stores.tasks);
  patchMethod(PlannerTask, 'findOneAndUpdate', taskOps.findOneAndUpdate);
  patchMethod(PlannerTask, 'updateOne', taskOps.updateOne);

  const goalOps = makeModelOps(stores.goals);
  patchMethod(MonthlyGoal, 'findOneAndUpdate', goalOps.findOneAndUpdate);
  patchMethod(MonthlyGoal, 'updateOne', goalOps.updateOne);
  patchMethod(MonthlyGoal, 'findById', async (id) => {
    const found = stores.goals.find((g) => String(g._id) === String(id));
    return found ? { ...found } : null;
  });

  const milestoneOps = makeModelOps(stores.milestones);
  patchMethod(WeeklyMilestone, 'findOneAndUpdate', milestoneOps.findOneAndUpdate);
  patchMethod(WeeklyMilestone, 'updateOne', milestoneOps.updateOne);

  patchMethod(Notification, 'create', async (payload) => {
    if (
      payload.dedupeKey &&
      stores.notifications.some((n) => n.dedupeKey && n.dedupeKey === payload.dedupeKey)
    ) {
      const dupErr = new Error('E11000 duplicate key error');
      dupErr.code = 11000;
      throw dupErr;
    }
    const created = {
      _id: new mongoose.Types.ObjectId().toString(),
      read: false,
      readAt: null,
      createdAt: new Date(),
      ...payload,
    };
    stores.notifications.push(created);
    return created;
  });

  try {
    await fn(stores);
  } finally {
    for (let i = patches.length - 1; i >= 0; i -= 1) {
      const [obj, prop, orig] = patches[i];
      obj[prop] = orig;
    }
  }
};

test('Timezone conversion converts local planner reminder times accurately to UTC', () => {
  assert.equal(isValidTimeZone('Asia/Kolkata'), true);
  assert.equal(isValidTimeZone('America/New_York'), true);
  assert.equal(isValidTimeZone('Invalid/Timezone_XYZ'), false);

  // 2026-12-01 09:30 Asia/Kolkata (UTC+05:30) == 2026-12-01T04:00:00.000Z
  const istUtc = zonedDateTimeToUtc('2026-12-01', '09:30', 'Asia/Kolkata');
  assert.equal(istUtc.toISOString(), '2026-12-01T04:00:00.000Z');

  // 2026-12-01 09:30 America/New_York (EST UTC-05:00) == 2026-12-01T14:30:00.000Z
  const nyUtc = zonedDateTimeToUtc('2026-12-01', '09:30', 'America/New_York');
  assert.equal(nyUtc.toISOString(), '2026-12-01T14:30:00.000Z');

  // Editing unrelated task fields with same schedule preserves existing reminderSentAt
  const sentAt = new Date('2026-12-01T04:00:05.000Z');
  const first = buildReminderFields({
    enabled: true,
    dateInput: '2026-12-01',
    time: '09:30',
    timeZone: 'Asia/Kolkata',
  });
  const preserved = buildReminderFields({
    enabled: true,
    dateInput: '2026-12-01',
    time: '09:30',
    timeZone: 'Asia/Kolkata',
    existing: { ...first, reminderSentAt: sentAt },
  });
  assert.equal(preserved.reminderSentAt.getTime(), sentAt.getTime());

  // Changing date resets reminderSentAt so rescheduled reminder fires once
  const rescheduled = buildReminderFields({
    enabled: true,
    dateInput: '2026-12-02',
    time: '09:30',
    timeZone: 'Asia/Kolkata',
    existing: { ...first, reminderSentAt: sentAt },
  });
  assert.equal(rescheduled.reminderSentAt, null);
});

test('Daily task reminders fire when due, skip future/completed/deleted/unconfigured tasks, and isolate owners', async () => {
  const now = new Date('2026-12-01T05:00:00.000Z'); // 10:30 IST
  const deletedTaskId = new mongoose.Types.ObjectId().toString();

  await withReminderStores(
    {
      tasks: [
        {
          user: USER_A,
          title: 'Pay rent invoice',
          dateKey: '2026-12-01',
          category: 'Finance',
          status: 'Pending',
          reminderEnabled: true,
          reminderTime: '09:30',
          reminderTimezone: 'Asia/Kolkata',
          reminderAt: zonedDateTimeToUtc('2026-12-01', '09:30', 'Asia/Kolkata'), // 04:00Z <= 05:00Z (due)
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
        {
          user: USER_A,
          title: 'Evening portfolio check',
          dateKey: '2026-12-01',
          category: 'Finance',
          status: 'Pending',
          reminderEnabled: true,
          reminderTime: '18:00',
          reminderTimezone: 'Asia/Kolkata',
          reminderAt: zonedDateTimeToUtc('2026-12-01', '18:00', 'Asia/Kolkata'), // 12:30Z > 05:00Z (future)
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
        {
          user: USER_A,
          title: 'Already finished task',
          dateKey: '2026-12-01',
          category: 'Personal',
          status: 'Completed',
          reminderEnabled: true,
          reminderTime: '08:00',
          reminderTimezone: 'Asia/Kolkata',
          reminderAt: zonedDateTimeToUtc('2026-12-01', '08:00', 'Asia/Kolkata'),
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
        {
          user: USER_A,
          title: 'Task without reminder',
          dateKey: '2026-12-01',
          category: 'Personal',
          status: 'Pending',
          reminderEnabled: false,
          reminderAt: null,
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
        {
          _id: deletedTaskId,
          user: USER_A,
          title: 'Task that gets deleted before worker runs',
          dateKey: '2026-12-01',
          category: 'Work',
          status: 'Pending',
          reminderEnabled: true,
          reminderTime: '09:00',
          reminderTimezone: 'Asia/Kolkata',
          reminderAt: zonedDateTimeToUtc('2026-12-01', '09:00', 'Asia/Kolkata'),
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
        {
          user: USER_B,
          title: 'User B budget review',
          dateKey: '2026-12-01',
          category: 'Finance',
          status: 'Pending',
          reminderEnabled: true,
          reminderTime: '09:15',
          reminderTimezone: 'Asia/Kolkata',
          reminderAt: zonedDateTimeToUtc('2026-12-01', '09:15', 'Asia/Kolkata'),
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
      ],
    },
    async (stores) => {
      // Simulate deleting the task before the worker ticks
      const delIdx = stores.tasks.findIndex((t) => t._id === deletedTaskId);
      stores.tasks.splice(delIdx, 1);

      const result = await processDuePlannerReminders({ now });
      assert.equal(result.tasks.created, 2); // Only User A's due task + User B's due task

      const userANotifs = stores.notifications.filter((n) => String(n.userId) === USER_A);
      const userBNotifs = stores.notifications.filter((n) => String(n.userId) === USER_B);

      assert.equal(userANotifs.length, 1);
      assert.equal(userANotifs[0].type, 'planner');
      assert.match(userANotifs[0].title, /Pay rent invoice/);
      assert.equal(userANotifs[0].actionUrl, '/planner?tab=tasks&date=2026-12-01');

      assert.equal(userBNotifs.length, 1);
      assert.match(userBNotifs[0].title, /User B budget review/);
      assert.equal(userANotifs.some((n) => /User B/.test(n.title)), false);
      assert.equal(stores.notifications.some((n) => /deleted/.test(n.title)), false);
      assert.equal(stores.notifications.some((n) => /Already finished/.test(n.title)), false);
      assert.equal(stores.notifications.some((n) => /Evening portfolio/.test(n.title)), false);
    }
  );
});

test('Due monthly goal and milestone reminders create notifications and block duplicates across restarts and overlapping runs', async () => {
  const goalId = new mongoose.Types.ObjectId().toString();
  const completedGoalId = new mongoose.Types.ObjectId().toString();
  const now = new Date('2026-12-01T10:00:00.000Z');

  await withReminderStores(
    {
      goals: [
        {
          _id: goalId,
          user: USER_A,
          title: 'Save Emergency Fund',
          category: 'Finance',
          targetDate: new Date('2026-12-31T00:00:00Z'),
          status: 'In Progress',
          reminderEnabled: true,
          reminderDate: '2026-12-01',
          reminderTime: '09:00',
          reminderTimezone: 'UTC',
          reminderAt: new Date('2026-12-01T09:00:00.000Z'),
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
        {
          _id: completedGoalId,
          user: USER_A,
          title: 'Completed Goal',
          category: 'Personal',
          targetDate: new Date('2026-12-31T00:00:00Z'),
          status: 'Completed',
          reminderEnabled: true,
          reminderDate: '2026-12-01',
          reminderTime: '09:00',
          reminderTimezone: 'UTC',
          reminderAt: new Date('2026-12-01T09:00:00.000Z'),
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
      ],
      milestones: [
        {
          user: USER_A,
          monthlyGoal: goalId,
          title: 'Week 1 Deposit',
          weekNumber: 1,
          deadline: new Date('2026-12-07T00:00:00Z'),
          reminderEnabled: true,
          reminderDate: '2026-12-01',
          reminderTime: '09:30',
          reminderTimezone: 'UTC',
          reminderAt: new Date('2026-12-01T09:30:00.000Z'),
          reminderSentAt: null,
          reminderProcessingAt: null,
        },
      ],
    },
    async (stores) => {
      // Simulate overlapping worker executions
      await Promise.all([
        processDuePlannerReminders({ now }),
        processDuePlannerReminders({ now }),
      ]);

      assert.equal(stores.notifications.length, 2);
      assert.equal(stores.notifications[0].actionUrl, '/planner?tab=goals');
      assert.equal(stores.notifications[1].actionUrl, '/planner?tab=goals');
      assert.match(stores.notifications[0].title, /Save Emergency Fund/);
      assert.match(stores.notifications[1].title, /Week 1 Deposit/);

      // Simulate worker restart & resetting reminderSentAt manually while dedupeKey already exists
      stopReminderWorker();
      stores.goals[0].reminderSentAt = null;
      const afterRestart = await processDuePlannerReminders({ now: new Date('2026-12-01T11:00:00.000Z') });
      assert.equal(afterRestart.goals.duplicatesSkipped, 1);
      assert.equal(stores.notifications.length, 2);

      // Start/stop interval lifecycle cleanly without leaking handles
      const timer = startReminderWorker(60000);
      assert.ok(timer);
      stopReminderWorker();
    }
  );
});
