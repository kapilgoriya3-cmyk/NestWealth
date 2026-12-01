/**
 * Pure date, progress calculation, and rule-based plan generation helpers
 * for the NestWealth Daily & Monthly Planner module.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Convert a Date or YYYY-MM-DD string into a normalized YYYY-MM-DD string and UTC midnight Date.
 */
const normalizeDateInput = (input) => {
  if (!input) return null;
  const str = String(input).trim();
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(str);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    const dateKey = `${y}-${m}-${d}`;
    const parsed = new Date(`${dateKey}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) return null;
    return { dateKey, date: parsed };
  }

  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) return null;
  const y = parsed.getUTCFullYear();
  const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const d = String(parsed.getUTCDate()).padStart(2, '0');
  const dateKey = `${y}-${m}-${d}`;
  return { dateKey, date: new Date(`${dateKey}T00:00:00.000Z`) };
};

const addDaysToKey = (dateKey, days) => {
  const base = new Date(`${dateKey}T00:00:00.000Z`);
  const next = new Date(base.getTime() + days * DAY_MS);
  return next.toISOString().slice(0, 10);
};

/**
 * Deduplicate tasks by string ID so no task is ever counted twice.
 */
const deduplicateTasks = (tasks = []) => {
  const map = new Map();
  tasks.forEach((t) => {
    const id = String(t._id || t.id);
    if (!map.has(id)) map.set(id, t);
  });
  return Array.from(map.values());
};

/**
 * Calculate daily completion stats for a specific dateKey.
 */
const calculateDailyStats = (tasks = []) => {
  const unique = deduplicateTasks(tasks);
  const totalTasks = unique.length;
  const completedTasks = unique.filter((t) => t.status === 'Completed').length;
  const pendingTasks = unique.filter((t) => t.status === 'Pending').length;
  const skippedTasks = unique.filter((t) => t.status === 'Skipped').length;
  const completionPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    totalTasks,
    completedTasks,
    pendingTasks,
    skippedTasks,
    completionPercentage,
  };
};

/**
 * Calculate completion stats for a single WeeklyMilestone based on its linked tasks.
 */
const calculateMilestoneProgress = (milestone, tasks = []) => {
  const mId = String(milestone._id || milestone.id);
  const linked = deduplicateTasks(
    tasks.filter((t) => t.weeklyMilestone && String(t.weeklyMilestone._id || t.weeklyMilestone) === mId)
  );
  const totalTasks = linked.length;
  const completedTasks = linked.filter((t) => t.status === 'Completed').length;
  const pendingTasks = linked.filter((t) => t.status === 'Pending').length;
  const progressPercentage = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  return {
    totalTasks,
    completedTasks,
    pendingTasks,
    progressPercentage,
    isCompleted: totalTasks > 0 && completedTasks === totalTasks,
  };
};

/**
 * Calculate MonthlyGoal progress, clearly separating linked task completion
 * from manually updated measurable target progress.
 */
const calculateMonthlyGoalProgress = (goal, milestones = [], tasks = []) => {
  const goalId = String(goal._id || goal.id);
  const goalMilestones = milestones.filter(
    (m) => String(m.monthlyGoal._id || m.monthlyGoal) === goalId
  );
  const milestoneIdSet = new Set(goalMilestones.map((m) => String(m._id || m.id)));

  // Collect tasks linked directly to the goal OR to any of its weekly milestones (deduplicated)
  const linkedTasks = deduplicateTasks(
    tasks.filter((t) => {
      const tGoal = t.monthlyGoal ? String(t.monthlyGoal._id || t.monthlyGoal) : null;
      const tMile = t.weeklyMilestone ? String(t.weeklyMilestone._id || t.weeklyMilestone) : null;
      return tGoal === goalId || (tMile && milestoneIdSet.has(tMile));
    })
  );

  const totalLinkedTasks = linkedTasks.length;
  const completedLinkedTasks = linkedTasks.filter((t) => t.status === 'Completed').length;
  const taskProgressPercentage =
    totalLinkedTasks > 0 ? Math.round((completedLinkedTasks / totalLinkedTasks) * 100) : null;

  const hasMeasurableTarget = typeof goal.targetValue === 'number' && goal.targetValue > 0;
  const measurableProgressPercentage = hasMeasurableTarget
    ? Math.min(100, Math.round(((goal.currentValue || 0) / goal.targetValue) * 100))
    : null;

  const enrichedMilestones = goalMilestones
    .slice()
    .sort((a, b) => (a.weekNumber || 0) - (b.weekNumber || 0))
    .map((m) => {
      const mPlain = typeof m.toObject === 'function' ? m.toObject() : { ...m };
      return {
        ...mPlain,
        ...calculateMilestoneProgress(m, linkedTasks),
      };
    });

  const completedMilestones = enrichedMilestones.filter((m) => m.isCompleted).length;

  let progressPercentage = 0;
  let progressBasis = 'none';
  if (taskProgressPercentage !== null) {
    progressPercentage = taskProgressPercentage;
    progressBasis = measurableProgressPercentage !== null ? 'tasks_and_measurable' : 'tasks';
  } else if (measurableProgressPercentage !== null) {
    progressPercentage = measurableProgressPercentage;
    progressBasis = 'measurable';
  } else if (goal.status === 'Completed') {
    progressPercentage = 100;
    progressBasis = 'status';
  }

  return {
    totalLinkedTasks,
    completedLinkedTasks,
    taskProgressPercentage,
    hasMeasurableTarget,
    measurableProgressPercentage,
    progressPercentage,
    progressBasis,
    totalMilestones: enrichedMilestones.length,
    completedMilestones,
    milestones: enrichedMilestones,
  };
};

/**
 * Compute 7-day Monday..Sunday weekly completion overview around `referenceDateKey`.
 */
const calculateWeeklyOverview = (referenceDateKey, tasks = [], milestones = []) => {
  const refDate = new Date(`${referenceDateKey}T00:00:00.000Z`);
  const day = refDate.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  const mondayKey = addDaysToKey(referenceDateKey, offsetToMonday);
  const sundayKey = addDaysToKey(mondayKey, 6);

  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weekDays = [];
  const weekTasks = [];

  for (let i = 0; i < 7; i++) {
    const dk = addDaysToKey(mondayKey, i);
    const dayTasks = tasks.filter((t) => t.dateKey === dk);
    weekTasks.push(...dayTasks);
    const stats = calculateDailyStats(dayTasks);
    weekDays.push({
      dateKey: dk,
      day: dayNames[i],
      ...stats,
    });
  }

  const weekMilestones = milestones.filter((m) => {
    const startK = normalizeDateInput(m.startDate)?.dateKey;
    const endK = normalizeDateInput(m.deadline)?.dateKey;
    return startK && endK && startK <= sundayKey && endK >= mondayKey;
  });

  const completedWeekMilestones = weekMilestones.filter(
    (m) => calculateMilestoneProgress(m, tasks).isCompleted
  ).length;

  const weekSummary = calculateDailyStats(weekTasks);

  return {
    weekStart: mondayKey,
    weekEnd: sundayKey,
    days: weekDays,
    totalTasks: weekSummary.totalTasks,
    completedTasks: weekSummary.completedTasks,
    pendingTasks: weekSummary.pendingTasks,
    taskCompletionPercentage: weekSummary.completionPercentage,
    totalMilestones: weekMilestones.length,
    completedMilestones: completedWeekMilestones,
    milestoneCompletionPercentage:
      weekMilestones.length > 0
        ? Math.round((completedWeekMilestones / weekMilestones.length) * 100)
        : 0,
  };
};

/**
 * Rule-based Goal Plan Generator.
 * Produces reviewable weekly milestones and daily tasks without calling any paid AI API.
 */
const generateSuggestedPlan = ({
  title = '',
  description = '',
  category = 'Personal',
  startDate,
  targetDate,
  priority = 'Medium',
}) => {
  const startNorm = normalizeDateInput(startDate) || normalizeDateInput(new Date());
  const endNorm =
    normalizeDateInput(targetDate) ||
    normalizeDateInput(addDaysToKey(startNorm.dateKey, 29));

  const startKey = startNorm.dateKey;
  const endKey = endNorm.dateKey >= startKey ? endNorm.dateKey : addDaysToKey(startKey, 29);

  const totalDays = Math.max(
    7,
    Math.min(60, Math.round((new Date(`${endKey}T00:00:00Z`) - new Date(`${startKey}T00:00:00Z`)) / DAY_MS) + 1)
  );
  const weekCount = Math.max(1, Math.min(6, Math.round(totalDays / 7) || 4));
  const combined = `${title} ${description}`.toLowerCase();

  let templates;

  if (/javascript|js\b|typescript|react|node|python|java\b|coding|programming|web dev/.test(combined)) {
    const topic = title.replace(/^learn\s+/i, '').replace(/\s+in\s+\d+\s+days?/i, '').trim() || 'Core Programming';
    templates = [
      {
        title: `Week 1: ${topic} Fundamentals`,
        description: 'Core syntax, variables, data types, control flow, and basic exercises.',
        tasks: [
          { title: `Set up environment & study ${topic} syntax`, durationMinutes: 45, priority: 'High' },
          { title: `Practice variables, operators & conditionals`, durationMinutes: 45, priority: 'Medium' },
          { title: `Solve 5 loop and control-flow exercises`, durationMinutes: 45, priority: 'Medium' },
        ],
      },
      {
        title: 'Week 2: Functions, Arrays & Objects',
        description: 'Reusable functions, data structures, array transformations, and scope.',
        tasks: [
          { title: 'Study functions, parameters & scope', durationMinutes: 45, priority: 'High' },
          { title: 'Practice array methods (map, filter, reduce)', durationMinutes: 50, priority: 'Medium' },
          { title: 'Build exercises using objects & JSON data', durationMinutes: 45, priority: 'Medium' },
        ],
      },
      {
        title: 'Week 3: DOM, Events & Asynchronous Flows',
        description: 'Interactive UI manipulation, event handling, APIs, and async patterns.',
        tasks: [
          { title: 'Practice DOM selection and dynamic rendering', durationMinutes: 45, priority: 'High' },
          { title: 'Handle user events & form validation', durationMinutes: 45, priority: 'Medium' },
          { title: 'Fetch external API data with async/await', durationMinutes: 60, priority: 'High' },
        ],
      },
      {
        title: 'Week 4: Build a Mini Project',
        description: 'Apply everything in a complete hands-on mini project and review.',
        tasks: [
          { title: `Scope & scaffold ${topic} mini project`, durationMinutes: 60, priority: 'High' },
          { title: 'Implement core features & error handling', durationMinutes: 60, priority: 'High' },
          { title: 'Test edge cases, refactor & document learnings', durationMinutes: 45, priority: 'Medium' },
        ],
      },
    ];
  } else if (category === 'Finance' || /budget|save|invest|debt|finance|wealth|tax/.test(combined)) {
    templates = [
      {
        title: 'Week 1: Financial Audit & Baseline',
        description: 'Review income, fixed bills, and discretionary spending patterns.',
        tasks: [
          { title: 'Audit last 30 days of expenses by category', durationMinutes: 45, priority: 'High' },
          { title: 'List recurring subscriptions & cancel unused ones', durationMinutes: 30, priority: 'Medium' },
          { title: 'Define target savings & spending limits', durationMinutes: 30, priority: 'High' },
        ],
      },
      {
        title: 'Week 2: Cashflow & Budget Automation',
        description: 'Set category budgets and automate transfers.',
        tasks: [
          { title: 'Configure monthly category budgets in NestWealth', durationMinutes: 25, priority: 'High' },
          { title: 'Automate savings transfer on payday', durationMinutes: 20, priority: 'High' },
          { title: 'Log daily expenses for 5 consecutive days', durationMinutes: 15, priority: 'Medium' },
        ],
      },
      {
        title: 'Week 3: Optimization & Growth',
        description: 'Reduce top spending leaks and research asset allocation.',
        tasks: [
          { title: 'Review mid-month budget adherence', durationMinutes: 30, priority: 'Medium' },
          { title: 'Research low-cost index funds / emergency buffer', durationMinutes: 45, priority: 'Medium' },
          { title: 'Allocate surplus cashflow to savings goal', durationMinutes: 20, priority: 'High' },
        ],
      },
      {
        title: 'Week 4: Monthly Review & Next Month Plan',
        description: 'Measure net worth delta and lock in next month targets.',
        tasks: [
          { title: 'Compare planned budget vs actual spend', durationMinutes: 30, priority: 'High' },
          { title: 'Update measurable goal progress & notes', durationMinutes: 20, priority: 'Medium' },
          { title: 'Set targets for upcoming month', durationMinutes: 30, priority: 'Medium' },
        ],
      },
    ];
  } else if (category === 'Health' || /fitness|workout|run|gym|diet|sleep|meditat|health/.test(combined)) {
    templates = [
      {
        title: 'Week 1: Routine & Baseline Habit',
        description: 'Establish realistic schedule, warmups, and tracking.',
        tasks: [
          { title: 'Prepare weekly workout & hydration schedule', durationMinutes: 25, priority: 'High' },
          { title: 'Complete foundational 30-min movement session', durationMinutes: 30, priority: 'Medium' },
          { title: 'Plan balanced meals for the week', durationMinutes: 40, priority: 'Medium' },
        ],
      },
      {
        title: 'Week 2: Consistency & Form',
        description: 'Focus on steady execution and recovery.',
        tasks: [
          { title: 'Complete scheduled strength / cardio session', durationMinutes: 40, priority: 'High' },
          { title: 'Track sleep & recovery metrics', durationMinutes: 15, priority: 'Low' },
          { title: 'Mid-week mobility and stretching routine', durationMinutes: 25, priority: 'Medium' },
        ],
      },
      {
        title: 'Week 3: Progressive Challenge',
        description: 'Gradually increase intensity or duration.',
        tasks: [
          { title: 'Increase session intensity by 10%', durationMinutes: 45, priority: 'High' },
          { title: 'Audit nutrition & water intake', durationMinutes: 20, priority: 'Medium' },
          { title: 'Complete endurance checkpoint session', durationMinutes: 45, priority: 'Medium' },
        ],
      },
      {
        title: 'Week 4: Assessment & Sustainability',
        description: 'Evaluate results and lock in sustainable habits.',
        tasks: [
          { title: 'Measure progress against initial baseline', durationMinutes: 30, priority: 'High' },
          { title: 'Adjust routine for next month consistency', durationMinutes: 25, priority: 'Medium' },
          { title: 'Active recovery & reflection walk', durationMinutes: 30, priority: 'Low' },
        ],
      },
    ];
  } else {
    const cleanGoal = title.trim() || 'Goal';
    templates = [
      {
        title: `Week 1: Scope & Foundation for ${cleanGoal}`,
        description: 'Clarify requirements, gather resources, and take first action.',
        tasks: [
          { title: `Break down key outcomes for "${cleanGoal}"`, durationMinutes: 30, priority: 'High' },
          { title: 'Gather reference materials & tools needed', durationMinutes: 35, priority: 'Medium' },
          { title: 'Complete first foundational work block', durationMinutes: 45, priority: 'High' },
        ],
      },
      {
        title: 'Week 2: Core Execution Sprint',
        description: 'Build momentum with focused daily work sessions.',
        tasks: [
          { title: `Execute primary milestone work for "${cleanGoal}"`, durationMinutes: 45, priority: 'High' },
          { title: 'Review blockers and adjust approach', durationMinutes: 25, priority: 'Medium' },
          { title: 'Complete mid-sprint deliverable', durationMinutes: 50, priority: 'High' },
        ],
      },
      {
        title: 'Week 3: Deepening & Refinement',
        description: 'Iterate on quality, consistency, and feedback.',
        tasks: [
          { title: 'Refine work based on mid-month progress', durationMinutes: 45, priority: 'Medium' },
          { title: 'Tackle highest-priority remaining subtask', durationMinutes: 50, priority: 'High' },
          { title: 'Document progress & key takeaways', durationMinutes: 25, priority: 'Low' },
        ],
      },
      {
        title: 'Week 4: Completion & Review',
        description: 'Finalize deliverables and verify target completion.',
        tasks: [
          { title: `Finalize remaining items for "${cleanGoal}"`, durationMinutes: 60, priority: 'High' },
          { title: 'Verify quality & measurable outcomes', durationMinutes: 30, priority: 'Medium' },
          { title: 'Retrospective & plan follow-up goals', durationMinutes: 25, priority: 'Low' },
        ],
      },
    ];
  }

  const milestones = [];
  const tasks = [];
  const daysPerWeek = Math.max(1, Math.floor(totalDays / weekCount));

  for (let w = 0; w < weekCount; w++) {
    const tpl = templates[w % templates.length];
    const wStartOffset = w * daysPerWeek;
    const wEndOffset = w === weekCount - 1 ? totalDays - 1 : Math.min(totalDays - 1, (w + 1) * daysPerWeek - 1);
    const wStartKey = addDaysToKey(startKey, wStartOffset);
    const wDeadlineKey = addDaysToKey(startKey, wEndOffset);
    const weekNumber = w + 1;

    milestones.push({
      weekNumber,
      title: w < templates.length ? tpl.title : `Week ${weekNumber}: ${tpl.title.replace(/^Week \d+:\s*/i, '')}`,
      description: tpl.description,
      startDate: wStartKey,
      deadline: wDeadlineKey,
    });

    const weekSpan = Math.max(1, wEndOffset - wStartOffset + 1);
    tpl.tasks.forEach((taskTpl, idx) => {
      const dayStep = Math.min(weekSpan - 1, Math.floor((idx * weekSpan) / tpl.tasks.length));
      const scheduledKey = addDaysToKey(wStartKey, dayStep);
      tasks.push({
        weekNumber,
        title: taskTpl.title,
        description: `Suggested step for ${milestones[w].title}`,
        date: scheduledKey,
        startTime: idx === 0 ? '09:00' : idx === 1 ? '14:00' : '18:00',
        durationMinutes: taskTpl.durationMinutes || 30,
        category,
        priority: taskTpl.priority || priority,
      });
    });
  }

  return {
    isRuleBased: true,
    milestones,
    tasks,
  };
};

module.exports = {
  normalizeDateInput,
  addDaysToKey,
  deduplicateTasks,
  calculateDailyStats,
  calculateMilestoneProgress,
  calculateMonthlyGoalProgress,
  calculateWeeklyOverview,
  generateSuggestedPlan,
};
