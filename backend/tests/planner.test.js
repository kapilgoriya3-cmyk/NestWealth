const test = require('node:test');
const assert = require('node:assert/strict');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_suite_jwt_secret';

const {
  normalizeDateInput,
  addDaysToKey,
  calculateDailyStats,
  calculateMilestoneProgress,
  calculateMonthlyGoalProgress,
  calculateWeeklyOverview,
  generateSuggestedPlan,
} = require('../utils/plannerMetrics');
const PlannerTask = require('../models/PlannerTask');
const MonthlyGoal = require('../models/MonthlyGoal');
const WeeklyMilestone = require('../models/WeeklyMilestone');
const plannerController = require('../controllers/plannerController');

test('normalizeDateInput and addDaysToKey handle YYYY-MM-DD deterministically', () => {
  const norm = normalizeDateInput('2026-11-30');
  assert.equal(norm.dateKey, '2026-11-30');
  assert.equal(norm.date.toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(addDaysToKey('2026-11-30', 1), '2026-12-01');
  assert.equal(normalizeDateInput('invalid-date'), null);
});

test('calculateDailyStats computes completed/total and deduplicates identical tasks', () => {
  const tasks = [
    { _id: 't1', status: 'Completed' },
    { _id: 't1', status: 'Completed' }, // duplicate reference should not double count
    { _id: 't2', status: 'Pending' },
    { _id: 't3', status: 'Skipped' },
    { _id: 't4', status: 'Completed' },
  ];
  const stats = calculateDailyStats(tasks);
  assert.equal(stats.totalTasks, 4);
  assert.equal(stats.completedTasks, 2);
  assert.equal(stats.pendingTasks, 1);
  assert.equal(stats.skippedTasks, 1);
  assert.equal(stats.completionPercentage, 50);
});

test('calculateMonthlyGoalProgress deduplicates tasks and separates task vs measurable progress', () => {
  const goal = {
    _id: 'g1',
    title: 'Learn JavaScript in 30 days',
    targetValue: 20,
    currentValue: 5,
    unit: 'lessons',
    status: 'In Progress',
  };
  const milestones = [
    {
      _id: 'm1',
      monthlyGoal: 'g1',
      weekNumber: 1,
      title: 'Week 1: Fundamentals',
      startDate: new Date('2026-11-01T00:00:00Z'),
      deadline: new Date('2026-11-07T00:00:00Z'),
    },
    {
      _id: 'm2',
      monthlyGoal: 'g1',
      weekNumber: 2,
      title: 'Week 2: Functions',
      startDate: new Date('2026-11-08T00:00:00Z'),
      deadline: new Date('2026-11-14T00:00:00Z'),
    },
  ];
  // t1 is linked to BOTH goal g1 and milestone m1 -> must only be counted once!
  const tasks = [
    { _id: 't1', monthlyGoal: 'g1', weeklyMilestone: 'm1', status: 'Completed' },
    { _id: 't2', monthlyGoal: 'g1', weeklyMilestone: 'm1', status: 'Completed' },
    { _id: 't3', monthlyGoal: null, weeklyMilestone: 'm2', status: 'Pending' },
    { _id: 't4', monthlyGoal: 'g1', weeklyMilestone: null, status: 'Pending' },
  ];

  const m1Progress = calculateMilestoneProgress(milestones[0], tasks);
  assert.equal(m1Progress.totalTasks, 2);
  assert.equal(m1Progress.completedTasks, 2);
  assert.equal(m1Progress.progressPercentage, 100);
  assert.equal(m1Progress.isCompleted, true);

  const goalProgress = calculateMonthlyGoalProgress(goal, milestones, tasks);
  assert.equal(goalProgress.totalLinkedTasks, 4);
  assert.equal(goalProgress.completedLinkedTasks, 2);
  assert.equal(goalProgress.taskProgressPercentage, 50);
  assert.equal(goalProgress.measurableProgressPercentage, 25);
  assert.equal(goalProgress.progressBasis, 'tasks_and_measurable');
  assert.equal(goalProgress.completedMilestones, 1);
  assert.equal(goalProgress.totalMilestones, 2);
});

test('calculateWeeklyOverview aggregates Mon-Sun tasks and milestones accurately', () => {
  const tasks = [
    { _id: 't1', dateKey: '2026-11-30', status: 'Completed' }, // Mon
    { _id: 't2', dateKey: '2026-12-02', status: 'Pending' },   // Wed
  ];
  const milestones = [
    {
      _id: 'm1',
      startDate: new Date('2026-11-30T00:00:00Z'),
      deadline: new Date('2026-12-06T00:00:00Z'),
    },
  ];
  const weekly = calculateWeeklyOverview('2026-11-30', tasks, milestones);
  assert.equal(weekly.weekStart, '2026-11-30');
  assert.equal(weekly.weekEnd, '2026-12-06');
  assert.equal(weekly.days.length, 7);
  assert.equal(weekly.totalTasks, 2);
  assert.equal(weekly.completedTasks, 1);
  assert.equal(weekly.taskCompletionPercentage, 50);
  assert.equal(weekly.totalMilestones, 1);
  assert.equal(weekly.completedMilestones, 0);
});

test('generateSuggestedPlan creates rule-based milestones and tasks for JavaScript goal', () => {
  const plan = generateSuggestedPlan({
    title: 'Learn JavaScript in 30 days',
    category: 'Learning',
    startDate: '2026-12-01',
    targetDate: '2026-12-30',
    priority: 'High',
  });

  assert.equal(plan.isRuleBased, true);
  assert.equal(plan.milestones.length, 4);
  assert.ok(plan.tasks.length >= 12);
  assert.ok(plan.milestones[0].title.includes('Week 1'));
  assert.ok(plan.tasks.every((t) => t.durationMinutes >= 5 && /^\d{4}-\d{2}-\d{2}$/.test(t.date)));
});

test('Planner controllers enforce strict user ownership isolation (403 on cross-user access)', async () => {
  const origTaskFindById = PlannerTask.findById;
  const origGoalFindById = MonthlyGoal.findById;
  const origMilestoneFindById = WeeklyMilestone.findById;

  const ownerId = 'user-owner-1';
  const attackerId = 'user-attacker-2';

  PlannerTask.findById = async () => ({ _id: 'task-1', user: ownerId });
  MonthlyGoal.findById = async () => ({ _id: 'goal-1', user: ownerId });
  WeeklyMilestone.findById = async () => ({ _id: 'mile-1', user: ownerId, monthlyGoal: 'goal-1' });

  const mockRes = () => {
    const out = { statusCode: 200, body: null };
    return {
      status(code) {
        out.statusCode = code;
        return this;
      },
      json(payload) {
        out.body = payload;
        return out;
      },
      out,
    };
  };

  try {
    const r1 = mockRes();
    await plannerController.updateTaskStatus(
      { params: { id: 'task-1' }, body: { status: 'Completed' }, user: { id: attackerId } },
      r1,
      (e) => { throw e; }
    );
    assert.equal(r1.out.statusCode, 403);

    const r2 = mockRes();
    await plannerController.deleteTask(
      { params: { id: 'task-1' }, user: { id: attackerId } },
      r2,
      (e) => { throw e; }
    );
    assert.equal(r2.out.statusCode, 403);

    const r3 = mockRes();
    await plannerController.updateMonthlyGoal(
      { params: { id: 'goal-1' }, body: { title: 'Hijacked' }, user: { id: attackerId } },
      r3,
      (e) => { throw e; }
    );
    assert.equal(r3.out.statusCode, 403);

    const r4 = mockRes();
    await plannerController.deleteMilestone(
      { params: { id: 'mile-1' }, user: { id: attackerId } },
      r4,
      (e) => { throw e; }
    );
    assert.equal(r4.out.statusCode, 403);

    // Cross-user link prevention when creating a task referencing another user's goal
    const r5 = mockRes();
    await plannerController.createTask(
      {
        body: { title: 'Sneaky task', date: '2026-12-01', monthlyGoal: 'goal-1' },
        user: { id: attackerId },
      },
      r5,
      (e) => { throw e; }
    );
    assert.equal(r5.out.statusCode, 403);
  } finally {
    PlannerTask.findById = origTaskFindById;
    MonthlyGoal.findById = origGoalFindById;
    WeeklyMilestone.findById = origMilestoneFindById;
  }
});
