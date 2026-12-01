const MonthlyGoal = require('../models/MonthlyGoal');
const WeeklyMilestone = require('../models/WeeklyMilestone');
const PlannerTask = require('../models/PlannerTask');
const { PLANNER_CATEGORIES, PLANNER_PRIORITIES, GOAL_STATUSES } = require('../models/MonthlyGoal');
const { TASK_STATUSES } = require('../models/PlannerTask');
const {
  normalizeDateInput,
  addDaysToKey,
  calculateDailyStats,
  calculateMonthlyGoalProgress,
  calculateWeeklyOverview,
  generateSuggestedPlan,
} = require('../utils/plannerMetrics');
const { TIME_PATTERN, buildReminderFields } = require('../utils/plannerReminders');

/**
 * Validate optional goal & milestone links belong to the authenticated user.
 */
const resolveTaskLinks = async (userId, monthlyGoalId, weeklyMilestoneId) => {
  let resolvedGoalId = monthlyGoalId || null;
  let resolvedMilestoneId = weeklyMilestoneId || null;

  if (resolvedMilestoneId) {
    const milestone = await WeeklyMilestone.findById(resolvedMilestoneId);
    if (!milestone) {
      return { error: { status: 404, message: 'Linked weekly milestone not found.' } };
    }
    if (milestone.user.toString() !== userId) {
      return { error: { status: 403, message: 'Not authorized to link this weekly milestone.' } };
    }
    if (resolvedGoalId && milestone.monthlyGoal.toString() !== String(resolvedGoalId)) {
      return { error: { status: 400, message: 'Milestone does not belong to the selected monthly goal.' } };
    }
    resolvedGoalId = milestone.monthlyGoal;
  }

  if (resolvedGoalId) {
    const goal = await MonthlyGoal.findById(resolvedGoalId);
    if (!goal) {
      return { error: { status: 404, message: 'Linked monthly goal not found.' } };
    }
    if (goal.user.toString() !== userId) {
      return { error: { status: 403, message: 'Not authorized to link this monthly goal.' } };
    }
  }

  return { monthlyGoal: resolvedGoalId, weeklyMilestone: resolvedMilestoneId };
};

// ============================================================================
// OVERVIEW
// ============================================================================

// @desc    Get planner overview (daily stats, active goals, deadlines, weekly overview)
// @route   GET /api/planner/overview?date=YYYY-MM-DD
// @access  Private
exports.getPlannerOverview = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const refNorm = normalizeDateInput(req.query.date) || normalizeDateInput(new Date());
    const todayKey = refNorm.dateKey;

    const [tasks, goals, milestones] = await Promise.all([
      PlannerTask.find({ user: userId }).sort({ dateKey: 1, startTime: 1, createdAt: 1 }),
      MonthlyGoal.find({ user: userId }).sort({ targetDate: 1, createdAt: -1 }),
      WeeklyMilestone.find({ user: userId }).sort({ deadline: 1 }),
    ]);

    const todayTasks = tasks.filter((t) => t.dateKey === todayKey);
    const todayStats = calculateDailyStats(todayTasks);
    const weeklyOverview = calculateWeeklyOverview(todayKey, tasks, milestones);

    const enrichedGoals = goals.map((g) => {
      const progress = calculateMonthlyGoalProgress(g, milestones, tasks);
      return {
        ...g.toObject(),
        ...progress,
      };
    });

    const activeMonthlyGoals = enrichedGoals.filter((g) => g.status !== 'Completed' && g.status !== 'Paused');

    const avgMonthlyGoalProgress =
      activeMonthlyGoals.length > 0
        ? Math.round(
            activeMonthlyGoals.reduce((sum, g) => sum + g.progressPercentage, 0) /
              activeMonthlyGoals.length
          )
        : enrichedGoals.length > 0
        ? Math.round(
            enrichedGoals.reduce((sum, g) => sum + g.progressPercentage, 0) / enrichedGoals.length
          )
        : 0;

    // Upcoming deadlines (goals and incomplete milestones due on or after todayKey within 14 days)
    const horizonKey = addDaysToKey(todayKey, 14);
    const upcomingDeadlines = [];

    enrichedGoals.forEach((g) => {
      const targetK = normalizeDateInput(g.targetDate)?.dateKey;
      if (targetK && g.status !== 'Completed' && targetK >= todayKey && targetK <= horizonKey) {
        upcomingDeadlines.push({
          id: g._id,
          type: 'goal',
          title: g.title,
          deadline: targetK,
          progressPercentage: g.progressPercentage,
          priority: g.priority,
        });
      }
      (g.milestones || []).forEach((m) => {
        const mKey = normalizeDateInput(m.deadline)?.dateKey;
        if (mKey && !m.isCompleted && mKey >= todayKey && mKey <= horizonKey) {
          upcomingDeadlines.push({
            id: m._id,
            type: 'milestone',
            title: m.title,
            goalTitle: g.title,
            deadline: mKey,
            progressPercentage: m.progressPercentage,
          });
        }
      });
    });

    upcomingDeadlines.sort((a, b) => a.deadline.localeCompare(b.deadline));

    res.status(200).json({
      success: true,
      data: {
        dateKey: todayKey,
        today: todayStats,
        activeGoalsCount: activeMonthlyGoals.length,
        totalGoalsCount: enrichedGoals.length,
        monthlyGoalProgress: avgMonthlyGoalProgress,
        activeGoals: activeMonthlyGoals.slice(0, 5),
        upcomingDeadlines: upcomingDeadlines.slice(0, 8),
        weeklyOverview,
      },
    });
  } catch (error) {
    next(error);
  }
};

// ============================================================================
// DAILY TASKS
// ============================================================================

// @desc    Get planner tasks with optional date, range, status, category, priority, goalId
// @route   GET /api/planner/tasks
// @access  Private
exports.getTasks = async (req, res, next) => {
  try {
    const { date, startDate, endDate, status, category, priority, goalId, milestoneId } = req.query;
    const query = { user: req.user.id };

    if (date) {
      const norm = normalizeDateInput(date);
      if (!norm) {
        return res.status(400).json({ success: false, message: 'Invalid date filter.' });
      }
      query.dateKey = norm.dateKey;
    } else if (startDate || endDate) {
      query.dateKey = {};
      if (startDate) {
        const sNorm = normalizeDateInput(startDate);
        if (!sNorm) return res.status(400).json({ success: false, message: 'Invalid startDate.' });
        query.dateKey.$gte = sNorm.dateKey;
      }
      if (endDate) {
        const eNorm = normalizeDateInput(endDate);
        if (!eNorm) return res.status(400).json({ success: false, message: 'Invalid endDate.' });
        query.dateKey.$lte = eNorm.dateKey;
      }
    }

    if (status && TASK_STATUSES.includes(status)) query.status = status;
    if (category && PLANNER_CATEGORIES.includes(category)) query.category = category;
    if (priority && PLANNER_PRIORITIES.includes(priority)) query.priority = priority;
    if (goalId) query.monthlyGoal = goalId;
    if (milestoneId) query.weeklyMilestone = milestoneId;

    const tasks = await PlannerTask.find(query)
      .populate('monthlyGoal', 'title category')
      .populate('weeklyMilestone', 'title weekNumber deadline')
      .sort({ dateKey: 1, startTime: 1, createdAt: 1 });

    res.status(200).json({
      success: true,
      count: tasks.length,
      stats: calculateDailyStats(tasks),
      data: tasks,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a daily planner task
// @route   POST /api/planner/tasks
// @access  Private
exports.createTask = async (req, res, next) => {
  try {
    const {
      title,
      description,
      date,
      startTime,
      durationMinutes,
      category,
      priority,
      status,
      monthlyGoal,
      weeklyMilestone,
      reminderEnabled,
      reminderTime,
      reminderTimezone,
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Task title is required.' });
    }

    const normDate = normalizeDateInput(date);
    if (!normDate) {
      return res.status(400).json({ success: false, message: 'A valid scheduled date is required.' });
    }

    if (startTime && !TIME_PATTERN.test(startTime.trim())) {
      return res.status(400).json({ success: false, message: 'Start time must use HH:mm format.' });
    }

    const parsedDuration =
      durationMinutes !== undefined && durationMinutes !== '' ? parseInt(durationMinutes, 10) : 30;
    if (!Number.isFinite(parsedDuration) || parsedDuration < 5 || parsedDuration > 1440) {
      return res.status(400).json({
        success: false,
        message: 'Estimated duration must be between 5 and 1440 minutes.',
      });
    }

    const reminderState = buildReminderFields({
      enabled: Boolean(reminderEnabled),
      dateInput: normDate.dateKey,
      time: reminderTime,
      timeZone: reminderTimezone,
      fallbackTime: startTime ? startTime.trim() : undefined,
      fallbackTimeZone: req.user?.preferences?.timezone || 'UTC',
    });
    if (reminderState.error) {
      return res.status(400).json({ success: false, message: reminderState.error });
    }

    const linkResult = await resolveTaskLinks(req.user.id, monthlyGoal, weeklyMilestone);
    if (linkResult.error) {
      return res.status(linkResult.error.status).json({
        success: false,
        message: linkResult.error.message,
      });
    }

    const resolvedStatus = TASK_STATUSES.includes(status) ? status : 'Pending';

    const task = await PlannerTask.create({
      user: req.user.id,
      title: title.trim(),
      description: description ? description.trim() : '',
      date: normDate.date,
      dateKey: normDate.dateKey,
      startTime: startTime ? startTime.trim() : '',
      durationMinutes: parsedDuration,
      category: PLANNER_CATEGORIES.includes(category) ? category : 'Personal',
      priority: PLANNER_PRIORITIES.includes(priority) ? priority : 'Medium',
      status: resolvedStatus,
      completedAt: resolvedStatus === 'Completed' ? new Date() : null,
      monthlyGoal: linkResult.monthlyGoal,
      weeklyMilestone: linkResult.weeklyMilestone,
      ...reminderState,
    });

    await task.populate([
      { path: 'monthlyGoal', select: 'title category' },
      { path: 'weeklyMilestone', select: 'title weekNumber deadline' },
    ]);

    res.status(201).json({
      success: true,
      data: task,
      message: 'Task created successfully.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a daily planner task
// @route   PUT /api/planner/tasks/:id
// @access  Private
exports.updateTask = async (req, res, next) => {
  try {
    const task = await PlannerTask.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found.' });
    }
    if (task.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized to modify this task.' });
    }

    const {
      title,
      description,
      date,
      startTime,
      durationMinutes,
      category,
      priority,
      status,
      monthlyGoal,
      weeklyMilestone,
      reminderEnabled,
      reminderTime,
      reminderTimezone,
    } = req.body;

    if (title !== undefined) {
      if (!title.trim()) {
        return res.status(400).json({ success: false, message: 'Task title cannot be empty.' });
      }
      task.title = title.trim();
    }
    if (description !== undefined) task.description = description.trim();
    if (date !== undefined) {
      const normDate = normalizeDateInput(date);
      if (!normDate) {
        return res.status(400).json({ success: false, message: 'Please provide a valid date.' });
      }
      task.date = normDate.date;
      task.dateKey = normDate.dateKey;
    }
    if (startTime !== undefined) {
      if (startTime && !TIME_PATTERN.test(startTime.trim())) {
        return res.status(400).json({ success: false, message: 'Start time must use HH:mm format.' });
      }
      task.startTime = startTime ? startTime.trim() : '';
    }
    if (durationMinutes !== undefined) {
      const parsedDuration = parseInt(durationMinutes, 10);
      if (!Number.isFinite(parsedDuration) || parsedDuration < 5 || parsedDuration > 1440) {
        return res.status(400).json({
          success: false,
          message: 'Duration must be between 5 and 1440 minutes.',
        });
      }
      task.durationMinutes = parsedDuration;
    }
    if (category && PLANNER_CATEGORIES.includes(category)) task.category = category;
    if (priority && PLANNER_PRIORITIES.includes(priority)) task.priority = priority;
    if (status && TASK_STATUSES.includes(status)) {
      task.status = status;
      task.completedAt = status === 'Completed' ? new Date() : null;
    }

    if (monthlyGoal !== undefined || weeklyMilestone !== undefined) {
      const nextGoal = monthlyGoal !== undefined ? monthlyGoal : task.monthlyGoal;
      const nextMilestone = weeklyMilestone !== undefined ? weeklyMilestone : task.weeklyMilestone;
      const linkResult = await resolveTaskLinks(req.user.id, nextGoal, nextMilestone);
      if (linkResult.error) {
        return res.status(linkResult.error.status).json({
          success: false,
          message: linkResult.error.message,
        });
      }
      task.monthlyGoal = linkResult.monthlyGoal;
      task.weeklyMilestone = linkResult.weeklyMilestone;
    }

    const shouldRecomputeReminder =
      reminderEnabled !== undefined ||
      reminderTime !== undefined ||
      reminderTimezone !== undefined ||
      (task.reminderEnabled && date !== undefined);

    if (shouldRecomputeReminder) {
      const nextEnabled = reminderEnabled !== undefined ? Boolean(reminderEnabled) : Boolean(task.reminderEnabled);
      const reminderState = buildReminderFields({
        enabled: nextEnabled,
        dateInput: task.dateKey,
        time: reminderTime !== undefined ? reminderTime : task.reminderTime,
        timeZone: reminderTimezone !== undefined ? reminderTimezone : task.reminderTimezone,
        fallbackTime: task.startTime || undefined,
        fallbackTimeZone: req.user?.preferences?.timezone || 'UTC',
        existing: task,
      });
      if (reminderState.error) {
        return res.status(400).json({ success: false, message: reminderState.error });
      }
      Object.assign(task, reminderState);
    }

    await task.save();
    await task.populate([
      { path: 'monthlyGoal', select: 'title category' },
      { path: 'weeklyMilestone', select: 'title weekNumber deadline' },
    ]);

    res.status(200).json({
      success: true,
      data: task,
      message: 'Task updated successfully.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update task status (Pending / Completed / Skipped)
// @route   PATCH /api/planner/tasks/:id/status
// @access  Private
exports.updateTaskStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const task = await PlannerTask.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found.' });
    }
    if (task.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    const nextStatus = status && TASK_STATUSES.includes(status)
      ? status
      : task.status === 'Completed'
      ? 'Pending'
      : 'Completed';

    task.status = nextStatus;
    task.completedAt = nextStatus === 'Completed' ? new Date() : null;
    await task.save();

    await task.populate([
      { path: 'monthlyGoal', select: 'title category' },
      { path: 'weeklyMilestone', select: 'title weekNumber deadline' },
    ]);

    res.status(200).json({
      success: true,
      data: task,
      message: `Task marked as ${nextStatus}.`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Reschedule a task to a new date (never auto-completes)
// @route   PATCH /api/planner/tasks/:id/reschedule
// @access  Private
exports.rescheduleTask = async (req, res, next) => {
  try {
    const { date, startTime } = req.body;
    const normDate = normalizeDateInput(date);
    if (!normDate) {
      return res.status(400).json({ success: false, message: 'Please provide a valid new date.' });
    }

    const task = await PlannerTask.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found.' });
    }
    if (task.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    if (startTime !== undefined) {
      if (startTime && !TIME_PATTERN.test(startTime.trim())) {
        return res.status(400).json({ success: false, message: 'Start time must use HH:mm format.' });
      }
      task.startTime = startTime ? startTime.trim() : '';
    }

    task.date = normDate.date;
    task.dateKey = normDate.dateKey;
    if (task.status === 'Skipped') {
      task.status = 'Pending';
    }
    if (task.reminderEnabled) {
      const reminderState = buildReminderFields({
        enabled: true,
        dateInput: task.dateKey,
        time: task.reminderTime,
        timeZone: task.reminderTimezone,
        fallbackTime: task.startTime || undefined,
        fallbackTimeZone: req.user?.preferences?.timezone || 'UTC',
        existing: task,
      });
      if (!reminderState.error) {
        Object.assign(task, reminderState);
      }
    }
    await task.save();

    await task.populate([
      { path: 'monthlyGoal', select: 'title category' },
      { path: 'weeklyMilestone', select: 'title weekNumber deadline' },
    ]);

    res.status(200).json({
      success: true,
      data: task,
      message: `Task rescheduled to ${normDate.dateKey}.`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a daily task
// @route   DELETE /api/planner/tasks/:id
// @access  Private
exports.deleteTask = async (req, res, next) => {
  try {
    const task = await PlannerTask.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ success: false, message: 'Task not found.' });
    }
    if (task.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    await task.deleteOne();
    res.status(200).json({ success: true, message: 'Task deleted successfully.' });
  } catch (error) {
    next(error);
  }
};

// ============================================================================
// MONTHLY GOALS & WEEKLY MILESTONES
// ============================================================================

// @desc    Get all monthly goals with milestones and calculated progress
// @route   GET /api/planner/goals
// @access  Private
exports.getMonthlyGoals = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const [goals, milestones, tasks] = await Promise.all([
      MonthlyGoal.find({ user: userId }).sort({ createdAt: -1 }),
      WeeklyMilestone.find({ user: userId }).sort({ weekNumber: 1, deadline: 1 }),
      PlannerTask.find({ user: userId }),
    ]);

    const data = goals.map((goal) => ({
      ...goal.toObject(),
      ...calculateMonthlyGoalProgress(goal, milestones, tasks),
    }));

    res.status(200).json({
      success: true,
      count: data.length,
      data,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Generate a rule-based suggested breakdown (NEVER writes to DB automatically)
// @route   POST /api/planner/goals/generate-plan
// @access  Private
exports.generateGoalPlan = async (req, res, next) => {
  try {
    const { title, description, category, startDate, targetDate, priority } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a goal title before generating a plan.',
      });
    }

    const plan = generateSuggestedPlan({
      title: title.trim(),
      description: description ? description.trim() : '',
      category: PLANNER_CATEGORIES.includes(category) ? category : 'Personal',
      startDate,
      targetDate,
      priority: PLANNER_PRIORITIES.includes(priority) ? priority : 'Medium',
    });

    res.status(200).json({
      success: true,
      data: plan,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a monthly goal (optionally saving user-reviewed milestones & tasks)
// @route   POST /api/planner/goals
// @access  Private
exports.createMonthlyGoal = async (req, res, next) => {
  try {
    const {
      title,
      description,
      category,
      startDate,
      targetDate,
      priority,
      targetValue,
      currentValue,
      unit,
      status,
      milestones = [],
      tasks = [],
      reminderEnabled,
      reminderDate,
      reminderTime,
      reminderTimezone,
    } = req.body;

    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Goal title is required.' });
    }

    const startNorm = normalizeDateInput(startDate);
    const targetNorm = normalizeDateInput(targetDate);
    if (!startNorm || !targetNorm) {
      return res.status(400).json({
        success: false,
        message: 'Valid start date and target date are required.',
      });
    }
    if (targetNorm.dateKey < startNorm.dateKey) {
      return res.status(400).json({
        success: false,
        message: 'Target date cannot be earlier than start date.',
      });
    }

    let parsedTargetVal = null;
    if (targetValue !== undefined && targetValue !== null && targetValue !== '') {
      parsedTargetVal = parseFloat(targetValue);
      if (!Number.isFinite(parsedTargetVal) || parsedTargetVal < 1) {
        return res.status(400).json({
          success: false,
          message: 'Measurable target value must be at least 1.',
        });
      }
    }

    const parsedCurrentVal =
      currentValue !== undefined && currentValue !== null && currentValue !== ''
        ? parseFloat(currentValue)
        : 0;
    if (!Number.isFinite(parsedCurrentVal) || parsedCurrentVal < 0) {
      return res.status(400).json({
        success: false,
        message: 'Current measurable value cannot be negative.',
      });
    }

    const resolvedCategory = PLANNER_CATEGORIES.includes(category) ? category : 'Personal';
    const resolvedPriority = PLANNER_PRIORITIES.includes(priority) ? priority : 'Medium';

    const goalReminderState = buildReminderFields({
      enabled: Boolean(reminderEnabled),
      dateInput: reminderDate,
      fallbackDateInput: targetNorm.dateKey,
      time: reminderTime,
      timeZone: reminderTimezone,
      fallbackTimeZone: req.user?.preferences?.timezone || 'UTC',
      includeReminderDate: true,
    });
    if (goalReminderState.error) {
      return res.status(400).json({ success: false, message: goalReminderState.error });
    }

    const goal = await MonthlyGoal.create({
      user: req.user.id,
      title: title.trim(),
      description: description ? description.trim() : '',
      category: resolvedCategory,
      startDate: startNorm.date,
      targetDate: targetNorm.date,
      priority: resolvedPriority,
      targetValue: parsedTargetVal,
      currentValue: parsedCurrentVal,
      unit: unit ? unit.trim() : '',
      status: GOAL_STATUSES.includes(status) ? status : 'In Progress',
      ...goalReminderState,
    });

    // Save any user-confirmed milestones & tasks
    const milestoneIdByWeek = new Map();
    const createdMilestones = [];

    if (Array.isArray(milestones) && milestones.length > 0) {
      for (let i = 0; i < milestones.length; i++) {
        const m = milestones[i];
        if (!m || !m.title || !m.title.trim()) continue;
        const mStart = normalizeDateInput(m.startDate) || startNorm;
        const mDeadline = normalizeDateInput(m.deadline) || targetNorm;
        const weekNumber = parseInt(m.weekNumber, 10) || i + 1;

        const created = await WeeklyMilestone.create({
          user: req.user.id,
          monthlyGoal: goal._id,
          title: m.title.trim(),
          description: m.description ? m.description.trim() : '',
          weekNumber,
          startDate: mStart.date,
          deadline: mDeadline.date,
        });
        createdMilestones.push(created);
        milestoneIdByWeek.set(weekNumber, created._id);
      }
    }

    const createdTasks = [];
    if (Array.isArray(tasks) && tasks.length > 0) {
      const docs = [];
      for (const t of tasks) {
        if (!t || !t.title || !t.title.trim()) continue;
        const tDate = normalizeDateInput(t.date) || startNorm;
        const dur = parseInt(t.durationMinutes, 10);
        const weekNum = parseInt(t.weekNumber, 10);
        docs.push({
          user: req.user.id,
          title: t.title.trim(),
          description: t.description ? t.description.trim() : '',
          date: tDate.date,
          dateKey: tDate.dateKey,
          startTime: t.startTime && TIME_PATTERN.test(t.startTime) ? t.startTime : '',
          durationMinutes: Number.isFinite(dur) && dur >= 5 && dur <= 1440 ? dur : 30,
          category: PLANNER_CATEGORIES.includes(t.category) ? t.category : resolvedCategory,
          priority: PLANNER_PRIORITIES.includes(t.priority) ? t.priority : resolvedPriority,
          status: 'Pending',
          monthlyGoal: goal._id,
          weeklyMilestone: milestoneIdByWeek.get(weekNum) || null,
        });
      }
      if (docs.length > 0) {
        const inserted = await PlannerTask.insertMany(docs);
        createdTasks.push(...inserted);
      }
    }

    const progress = calculateMonthlyGoalProgress(goal, createdMilestones, createdTasks);

    res.status(201).json({
      success: true,
      data: {
        ...goal.toObject(),
        ...progress,
      },
      message: 'Monthly goal saved successfully.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a monthly goal (including manual measurable progress)
// @route   PUT /api/planner/goals/:id
// @access  Private
exports.updateMonthlyGoal = async (req, res, next) => {
  try {
    const goal = await MonthlyGoal.findById(req.params.id);
    if (!goal) {
      return res.status(404).json({ success: false, message: 'Monthly goal not found.' });
    }
    if (goal.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    const {
      title,
      description,
      category,
      startDate,
      targetDate,
      priority,
      targetValue,
      currentValue,
      unit,
      status,
      reminderEnabled,
      reminderDate,
      reminderTime,
      reminderTimezone,
    } = req.body;

    if (title !== undefined) {
      if (!title.trim()) {
        return res.status(400).json({ success: false, message: 'Goal title cannot be empty.' });
      }
      goal.title = title.trim();
    }
    if (description !== undefined) goal.description = description.trim();
    if (category && PLANNER_CATEGORIES.includes(category)) goal.category = category;
    if (priority && PLANNER_PRIORITIES.includes(priority)) goal.priority = priority;
    if (status && GOAL_STATUSES.includes(status)) goal.status = status;
    if (unit !== undefined) goal.unit = unit.trim();

    if (startDate !== undefined) {
      const sNorm = normalizeDateInput(startDate);
      if (!sNorm) return res.status(400).json({ success: false, message: 'Invalid start date.' });
      goal.startDate = sNorm.date;
    }
    if (targetDate !== undefined) {
      const tNorm = normalizeDateInput(targetDate);
      if (!tNorm) return res.status(400).json({ success: false, message: 'Invalid target date.' });
      goal.targetDate = tNorm.date;
    }

    if (targetValue !== undefined) {
      if (targetValue === null || targetValue === '') {
        goal.targetValue = null;
      } else {
        const parsed = parseFloat(targetValue);
        if (!Number.isFinite(parsed) || parsed < 1) {
          return res.status(400).json({ success: false, message: 'Target value must be at least 1.' });
        }
        goal.targetValue = parsed;
      }
    }

    if (currentValue !== undefined) {
      const parsed = parseFloat(currentValue);
      if (!Number.isFinite(parsed) || parsed < 0) {
        return res.status(400).json({ success: false, message: 'Current value cannot be negative.' });
      }
      goal.currentValue = parsed;
    }

    if (
      reminderEnabled !== undefined ||
      reminderDate !== undefined ||
      reminderTime !== undefined ||
      reminderTimezone !== undefined
    ) {
      const nextEnabled =
        reminderEnabled !== undefined ? Boolean(reminderEnabled) : Boolean(goal.reminderEnabled);
      const reminderState = buildReminderFields({
        enabled: nextEnabled,
        dateInput: reminderDate !== undefined ? reminderDate : goal.reminderDate,
        fallbackDateInput: goal.targetDate,
        time: reminderTime !== undefined ? reminderTime : goal.reminderTime,
        timeZone: reminderTimezone !== undefined ? reminderTimezone : goal.reminderTimezone,
        fallbackTimeZone: req.user?.preferences?.timezone || 'UTC',
        existing: goal,
        includeReminderDate: true,
      });
      if (reminderState.error) {
        return res.status(400).json({ success: false, message: reminderState.error });
      }
      Object.assign(goal, reminderState);
    }

    await goal.save();

    const [milestones, tasks] = await Promise.all([
      WeeklyMilestone.find({ user: req.user.id, monthlyGoal: goal._id }),
      PlannerTask.find({ user: req.user.id }),
    ]);

    res.status(200).json({
      success: true,
      data: {
        ...goal.toObject(),
        ...calculateMonthlyGoalProgress(goal, milestones, tasks),
      },
      message: 'Monthly goal updated.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a monthly goal, its weekly milestones, and unlink tasks
// @route   DELETE /api/planner/goals/:id
// @access  Private
exports.deleteMonthlyGoal = async (req, res, next) => {
  try {
    const goal = await MonthlyGoal.findById(req.params.id);
    if (!goal) {
      return res.status(404).json({ success: false, message: 'Monthly goal not found.' });
    }
    if (goal.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    const milestones = await WeeklyMilestone.find({ user: req.user.id, monthlyGoal: goal._id });
    const milestoneIds = milestones.map((m) => m._id);

    await Promise.all([
      PlannerTask.updateMany(
        {
          user: req.user.id,
          $or: [{ monthlyGoal: goal._id }, { weeklyMilestone: { $in: milestoneIds } }],
        },
        { $set: { monthlyGoal: null, weeklyMilestone: null } }
      ),
      WeeklyMilestone.deleteMany({ user: req.user.id, monthlyGoal: goal._id }),
      goal.deleteOne(),
    ]);

    res.status(200).json({ success: true, message: 'Monthly goal deleted.' });
  } catch (error) {
    next(error);
  }
};

// @desc    Add a weekly milestone to a monthly goal
// @route   POST /api/planner/goals/:goalId/milestones
// @access  Private
exports.createMilestone = async (req, res, next) => {
  try {
    const goal = await MonthlyGoal.findById(req.params.goalId);
    if (!goal) {
      return res.status(404).json({ success: false, message: 'Monthly goal not found.' });
    }
    if (goal.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    const {
      title,
      description,
      weekNumber,
      startDate,
      deadline,
      reminderEnabled,
      reminderDate,
      reminderTime,
      reminderTimezone,
    } = req.body;
    if (!title || !title.trim()) {
      return res.status(400).json({ success: false, message: 'Milestone title is required.' });
    }

    const startNorm = normalizeDateInput(startDate) || normalizeDateInput(goal.startDate);
    const deadlineNorm = normalizeDateInput(deadline) || normalizeDateInput(goal.targetDate);

    const milestoneReminderState = buildReminderFields({
      enabled: Boolean(reminderEnabled),
      dateInput: reminderDate,
      fallbackDateInput: deadlineNorm.dateKey,
      time: reminderTime,
      timeZone: reminderTimezone,
      fallbackTimeZone: req.user?.preferences?.timezone || 'UTC',
      includeReminderDate: true,
    });
    if (milestoneReminderState.error) {
      return res.status(400).json({ success: false, message: milestoneReminderState.error });
    }

    const milestone = await WeeklyMilestone.create({
      user: req.user.id,
      monthlyGoal: goal._id,
      title: title.trim(),
      description: description ? description.trim() : '',
      weekNumber: Math.max(1, parseInt(weekNumber, 10) || 1),
      startDate: startNorm.date,
      deadline: deadlineNorm.date,
      ...milestoneReminderState,
    });

    res.status(201).json({
      success: true,
      data: milestone,
      message: 'Weekly milestone added.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a weekly milestone
// @route   PUT /api/planner/milestones/:id
// @access  Private
exports.updateMilestone = async (req, res, next) => {
  try {
    const milestone = await WeeklyMilestone.findById(req.params.id);
    if (!milestone) {
      return res.status(404).json({ success: false, message: 'Milestone not found.' });
    }
    if (milestone.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    const {
      title,
      description,
      weekNumber,
      startDate,
      deadline,
      reminderEnabled,
      reminderDate,
      reminderTime,
      reminderTimezone,
    } = req.body;
    if (title !== undefined) {
      if (!title.trim()) {
        return res.status(400).json({ success: false, message: 'Milestone title cannot be empty.' });
      }
      milestone.title = title.trim();
    }
    if (description !== undefined) milestone.description = description.trim();
    if (weekNumber !== undefined) milestone.weekNumber = Math.max(1, parseInt(weekNumber, 10) || 1);
    if (startDate !== undefined) {
      const sNorm = normalizeDateInput(startDate);
      if (!sNorm) return res.status(400).json({ success: false, message: 'Invalid start date.' });
      milestone.startDate = sNorm.date;
    }
    if (deadline !== undefined) {
      const dNorm = normalizeDateInput(deadline);
      if (!dNorm) return res.status(400).json({ success: false, message: 'Invalid deadline.' });
      milestone.deadline = dNorm.date;
    }

    if (
      reminderEnabled !== undefined ||
      reminderDate !== undefined ||
      reminderTime !== undefined ||
      reminderTimezone !== undefined
    ) {
      const nextEnabled =
        reminderEnabled !== undefined
          ? Boolean(reminderEnabled)
          : Boolean(milestone.reminderEnabled);
      const reminderState = buildReminderFields({
        enabled: nextEnabled,
        dateInput: reminderDate !== undefined ? reminderDate : milestone.reminderDate,
        fallbackDateInput: milestone.deadline,
        time: reminderTime !== undefined ? reminderTime : milestone.reminderTime,
        timeZone: reminderTimezone !== undefined ? reminderTimezone : milestone.reminderTimezone,
        fallbackTimeZone: req.user?.preferences?.timezone || 'UTC',
        existing: milestone,
        includeReminderDate: true,
      });
      if (reminderState.error) {
        return res.status(400).json({ success: false, message: reminderState.error });
      }
      Object.assign(milestone, reminderState);
    }

    await milestone.save();
    res.status(200).json({ success: true, data: milestone, message: 'Milestone updated.' });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a weekly milestone and unlink its tasks
// @route   DELETE /api/planner/milestones/:id
// @access  Private
exports.deleteMilestone = async (req, res, next) => {
  try {
    const milestone = await WeeklyMilestone.findById(req.params.id);
    if (!milestone) {
      return res.status(404).json({ success: false, message: 'Milestone not found.' });
    }
    if (milestone.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    await Promise.all([
      PlannerTask.updateMany(
        { user: req.user.id, weeklyMilestone: milestone._id },
        { $set: { weeklyMilestone: null } }
      ),
      milestone.deleteOne(),
    ]);

    res.status(200).json({ success: true, message: 'Weekly milestone deleted.' });
  } catch (error) {
    next(error);
  }
};
