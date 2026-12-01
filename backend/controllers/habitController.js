const Habit = require('../models/Habit');

/**
 * Determine whether a habit completed at `lastDate` belongs to a previous cycle
 * and should be reset to Pending for the current cycle.
 */
const needsPeriodReset = (habit, now = new Date()) => {
  if (habit.status !== 'Completed' || !habit.lastCompletedDate) {
    return false;
  }

  const last = new Date(habit.lastCompletedDate);
  if (habit.frequency === 'Daily') {
    return (
      last.getFullYear() !== now.getFullYear() ||
      last.getMonth() !== now.getMonth() ||
      last.getDate() !== now.getDate()
    );
  }

  if (habit.frequency === 'Weekly') {
    const startOfWeek = (d) => {
      const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const day = copy.getDay();
      const diff = copy.getDate() - day + (day === 0 ? -6 : 1);
      copy.setDate(diff);
      return copy.getTime();
    };
    return startOfWeek(last) !== startOfWeek(now);
  }

  if (habit.frequency === 'Monthly') {
    return last.getFullYear() !== now.getFullYear() || last.getMonth() !== now.getMonth();
  }

  return false;
};

// @desc    Get all habits for current user (auto-resetting stale completed habits)
// @route   GET /api/habits
// @access  Private
exports.getHabits = async (req, res, next) => {
  try {
    const habits = await Habit.find({ user: req.user.id }).sort({ createdAt: 1 });
    const now = new Date();

    const resets = [];
    habits.forEach((habit) => {
      if (needsPeriodReset(habit, now)) {
        habit.status = 'Pending';
        resets.push(habit.save());
      }
    });

    if (resets.length > 0) {
      await Promise.all(resets);
    }

    res.status(200).json({
      success: true,
      count: habits.length,
      data: habits,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new habit
// @route   POST /api/habits
// @access  Private
exports.createHabit = async (req, res, next) => {
  try {
    const { name, frequency, streak, streakUnit, status, icon } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please provide habit name.',
      });
    }

    const normalizedFreq = ['Daily', 'Weekly', 'Monthly'].includes(frequency) ? frequency : 'Daily';
    const parsedStreak = streak !== undefined ? Math.max(0, parseInt(streak, 10) || 0) : 0;
    const normalizedStatus = status === 'Completed' ? 'Completed' : 'Pending';

    const habit = await Habit.create({
      user: req.user.id,
      name: name.trim(),
      frequency: normalizedFreq,
      streak: parsedStreak,
      streakUnit:
        streakUnit ||
        (normalizedFreq === 'Weekly' ? 'weeks' : normalizedFreq === 'Monthly' ? 'months' : 'days'),
      status: normalizedStatus,
      icon: icon || '✓',
      lastCompletedDate: normalizedStatus === 'Completed' ? new Date() : null,
    });

    res.status(201).json({
      success: true,
      data: habit,
      message: 'New habit tracked successfully.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a habit
// @route   PUT /api/habits/:id
// @access  Private
exports.updateHabit = async (req, res, next) => {
  try {
    const habit = await Habit.findById(req.params.id);

    if (!habit) {
      return res.status(404).json({ success: false, message: 'Habit not found.' });
    }

    if (habit.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized to edit this habit.' });
    }

    const { name, frequency, streak, streakUnit, status, icon } = req.body;

    if (name && name.trim()) habit.name = name.trim();
    if (frequency && ['Daily', 'Weekly', 'Monthly'].includes(frequency)) {
      habit.frequency = frequency;
    }
    if (streak !== undefined) habit.streak = Math.max(0, parseInt(streak, 10) || 0);
    if (streakUnit && ['days', 'weeks', 'months'].includes(streakUnit)) {
      habit.streakUnit = streakUnit;
    }
    if (status && ['Completed', 'Pending'].includes(status)) {
      habit.status = status;
      if (status === 'Completed' && !habit.lastCompletedDate) {
        habit.lastCompletedDate = new Date();
      }
    }
    if (icon) habit.icon = icon;

    await habit.save();

    res.status(200).json({
      success: true,
      data: habit,
      message: 'Habit updated successfully.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Toggle habit status (Completed / Pending) & update streak
// @route   PATCH /api/habits/:id/toggle
// @access  Private
exports.toggleHabitStatus = async (req, res, next) => {
  try {
    const habit = await Habit.findById(req.params.id);

    if (!habit) {
      return res.status(404).json({ success: false, message: 'Habit not found.' });
    }

    if (habit.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    const isNowCompleted = habit.status !== 'Completed';
    habit.status = isNowCompleted ? 'Completed' : 'Pending';

    if (isNowCompleted) {
      habit.streak += 1;
      habit.lastCompletedDate = new Date();
    } else {
      habit.streak = Math.max(0, habit.streak - 1);
      habit.lastCompletedDate = null;
    }

    await habit.save();

    res.status(200).json({
      success: true,
      data: habit,
      message: isNowCompleted ? 'Habit marked as Completed! Great job!' : 'Habit status reset to Pending.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a habit
// @route   DELETE /api/habits/:id
// @access  Private
exports.deleteHabit = async (req, res, next) => {
  try {
    const habit = await Habit.findById(req.params.id);

    if (!habit) {
      return res.status(404).json({ success: false, message: 'Habit not found.' });
    }

    if (habit.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    await habit.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Habit deleted.',
      data: {},
    });
  } catch (error) {
    next(error);
  }
};

module.exports.needsPeriodReset = needsPeriodReset;
