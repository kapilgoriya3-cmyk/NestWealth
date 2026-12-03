const PlannerTask = require('../models/PlannerTask');
const MonthlyGoal = require('../models/MonthlyGoal');
const WeeklyMilestone = require('../models/WeeklyMilestone');
const { isDBConnected } = require('../config/db');
const { dispatchUserNotification } = require('./notificationDispatcher');

const DEFAULT_POLL_INTERVAL_MS = 30 * 1000;
const PROCESSING_LOCK_MS = 2 * 60 * 1000;

let workerTimer = null;
let inFlightSweep = null;

const formatShortDate = (d) => {
  if (!d) return '';
  try {
    return new Date(d).toISOString().slice(0, 10);
  } catch {
    return '';
  }
};

const truncateText = (str, max) => {
  if (!str) return '';
  return str.length > max ? `${str.slice(0, max - 1)}…` : str;
};

const buildTaskNotification = (task) => {
  const timeInfo = task.reminderTime ? ` at ${task.reminderTime}` : '';
  const catInfo = task.category ? ` (${task.category})` : '';
  return {
    userId: task.user,
    title: truncateText(`Task Reminder: ${task.title}`, 140),
    message: truncateText(
      `Scheduled for ${task.dateKey}${timeInfo}${catInfo}. Tap to open your Daily Planner.`,
      500
    ),
    type: 'planner',
    actionUrl: `/planner?tab=tasks&date=${encodeURIComponent(task.dateKey)}`,
    scheduledFor: task.reminderAt,
    deliveryStatus: 'delivered',
    sourceType: 'daily_task',
    sourceId: task._id,
    dedupeKey: `planner:daily_task:${task._id}:${new Date(task.reminderAt).toISOString()}`,
  };
};

const buildGoalNotification = (goal) => {
  const dateLabel = goal.reminderDate || formatShortDate(goal.targetDate);
  const timeInfo = goal.reminderTime ? ` at ${goal.reminderTime}` : '';
  return {
    userId: goal.user,
    title: truncateText(`Monthly Goal Reminder: ${goal.title}`, 140),
    message: truncateText(
      `Goal check-in${dateLabel ? ` for ${dateLabel}` : ''}${timeInfo} (${goal.category}).`,
      500
    ),
    type: 'planner',
    actionUrl: '/planner?tab=goals',
    scheduledFor: goal.reminderAt,
    deliveryStatus: 'delivered',
    sourceType: 'monthly_goal',
    sourceId: goal._id,
    dedupeKey: `planner:monthly_goal:${goal._id}:${new Date(goal.reminderAt).toISOString()}`,
  };
};

const buildMilestoneNotification = (milestone, goalTitle = '') => {
  const dateLabel = milestone.reminderDate || formatShortDate(milestone.deadline);
  const goalContext = goalTitle ? ` for "${goalTitle}"` : '';
  return {
    userId: milestone.user,
    title: truncateText(`Milestone Reminder: ${milestone.title}`, 140),
    message: truncateText(
      `Week ${milestone.weekNumber} milestone${goalContext}${dateLabel ? ` (${dateLabel})` : ''}.`,
      500
    ),
    type: 'planner',
    actionUrl: '/planner?tab=goals',
    scheduledFor: milestone.reminderAt,
    deliveryStatus: 'delivered',
    sourceType: 'weekly_milestone',
    sourceId: milestone._id,
    dedupeKey: `planner:weekly_milestone:${milestone._id}:${new Date(
      milestone.reminderAt
    ).toISOString()}`,
  };
};

const releaseClaimLock = async (Model, id) => {
  try {
    await Model.updateOne({ _id: id }, { $set: { reminderProcessingAt: null } });
  } catch {
    // Best-effort unlock; stale locks also expire after PROCESSING_LOCK_MS
  }
};

const processEntityBatch = async ({
  Model,
  eligibilityQuery,
  isEligible,
  buildPayload,
  now,
  batchLimit,
}) => {
  let created = 0;
  let duplicatesSkipped = 0;
  let skippedIneligible = 0;
  const lockCutoff = new Date(now.getTime() - PROCESSING_LOCK_MS);

  for (let i = 0; i < batchLimit; i += 1) {
    const claimFilter = {
      reminderEnabled: true,
      reminderSentAt: null,
      reminderAt: { $ne: null, $lte: now },
      ...eligibilityQuery,
      $or: [
        { reminderProcessingAt: null },
        { reminderProcessingAt: { $lt: lockCutoff } },
      ],
    };

    const claimed = await Model.findOneAndUpdate(
      claimFilter,
      { $set: { reminderProcessingAt: now } },
      { sort: { reminderAt: 1 }, new: true }
    );

    if (!claimed) break;

    try {
      const check = await isEligible(claimed);
      if (!check.ok) {
        await releaseClaimLock(Model, claimed._id);
        skippedIneligible += 1;
        continue;
      }

      const payload = buildPayload(claimed, check.meta);
      const dispatchResult = await dispatchUserNotification({
        ...payload,
        preferenceKey: 'pushPlannerReminders',
      });

      if (dispatchResult.deduplicated) {
        duplicatesSkipped += 1;
      } else if (dispatchResult.dbError) {
        throw dispatchResult.dbError;
      } else if (dispatchResult.created) {
        created += 1;
      }

      await Model.updateOne(
        { _id: claimed._id },
        { $set: { reminderSentAt: now, reminderProcessingAt: null } }
      );
    } catch (err) {
      await releaseClaimLock(Model, claimed._id);
      throw err;
    }
  }

  return { created, duplicatesSkipped, skippedIneligible };
};

/**
 * Process all due Daily Planner tasks, Monthly Goals, and Weekly Milestones.
 * Safe across restarts and concurrent worker ticks via atomic DB claims + Notification dedupeKey.
 */
const processDuePlannerReminders = async ({ now = new Date(), batchLimit = 50 } = {}) => {
  if (inFlightSweep) {
    return inFlightSweep;
  }

  inFlightSweep = (async () => {
    const taskStats = await processEntityBatch({
      Model: PlannerTask,
      eligibilityQuery: { status: { $nin: ['Completed', 'Skipped'] } },
      isEligible: async (task) => ({
        ok:
          Boolean(task.user) &&
          Boolean(task.reminderEnabled) &&
          !task.reminderSentAt &&
          task.status !== 'Completed' &&
          task.status !== 'Skipped',
      }),
      buildPayload: buildTaskNotification,
      now,
      batchLimit,
    });

    const goalStats = await processEntityBatch({
      Model: MonthlyGoal,
      eligibilityQuery: { status: { $nin: ['Completed', 'Paused'] } },
      isEligible: async (goal) => ({
        ok:
          Boolean(goal.user) &&
          Boolean(goal.reminderEnabled) &&
          !goal.reminderSentAt &&
          goal.status !== 'Completed' &&
          goal.status !== 'Paused',
      }),
      buildPayload: buildGoalNotification,
      now,
      batchLimit,
    });

    const milestoneStats = await processEntityBatch({
      Model: WeeklyMilestone,
      eligibilityQuery: {},
      isEligible: async (milestone) => {
        if (!milestone.user || !milestone.reminderEnabled || milestone.reminderSentAt) {
          return { ok: false };
        }
        const parentGoal = await MonthlyGoal.findById(milestone.monthlyGoal);
        if (
          !parentGoal ||
          String(parentGoal.user) !== String(milestone.user) ||
          parentGoal.status === 'Completed' ||
          parentGoal.status === 'Paused'
        ) {
          return { ok: false };
        }
        return { ok: true, meta: parentGoal.title };
      },
      buildPayload: buildMilestoneNotification,
      now,
      batchLimit,
    });

    return {
      tasks: taskStats,
      goals: goalStats,
      milestones: milestoneStats,
      totalCreated: taskStats.created + goalStats.created + milestoneStats.created,
    };
  })();

  try {
    return await inFlightSweep;
  } finally {
    inFlightSweep = null;
  }
};

const startReminderWorker = (intervalMs = DEFAULT_POLL_INTERVAL_MS) => {
  if (workerTimer) return workerTimer;

  const runTick = async () => {
    if (!isDBConnected()) return;
    try {
      await processDuePlannerReminders();
    } catch (err) {
      console.error('Planner reminder worker tick error:', err.message);
    }
  };

  // Initial overdue catch-up shortly after boot once MongoDB connects
  setTimeout(runTick, 3000).unref?.();
  workerTimer = setInterval(runTick, intervalMs);
  workerTimer.unref?.();
  return workerTimer;
};

const stopReminderWorker = () => {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
};

module.exports = {
  DEFAULT_POLL_INTERVAL_MS,
  PROCESSING_LOCK_MS,
  processDuePlannerReminders,
  startReminderWorker,
  stopReminderWorker,
};
