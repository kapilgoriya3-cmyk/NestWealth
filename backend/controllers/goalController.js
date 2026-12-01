const SavingsGoal = require('../models/SavingsGoal');
const Transaction = require('../models/Transaction');

const ICON_MAP = {
  shield: '🛡️',
  plane: '✈️',
  laptop: '💻',
  home: '🏠',
  car: '🚗',
  education: '🎓',
  general: '🎯',
};

// @desc    Get all savings goals for user
// @route   GET /api/goals
// @access  Private
exports.getGoals = async (req, res, next) => {
  try {
    const goals = await SavingsGoal.find({ user: req.user.id }).sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: goals.length,
      data: goals,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new savings goal
// @route   POST /api/goals
// @access  Private
exports.createGoal = async (req, res, next) => {
  try {
    const { name, targetAmount, savedAmount, targetDate, icon, iconType, category } = req.body;

    if (!name || !name.trim() || !targetAmount || !targetDate) {
      return res.status(400).json({
        success: false,
        message: 'Please provide goal name, target amount, and target date.',
      });
    }

    const parsedTarget = parseFloat(targetAmount);
    const parsedSaved = savedAmount !== undefined && savedAmount !== '' ? parseFloat(savedAmount) : 0;

    if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
      return res.status(400).json({ success: false, message: 'Target amount must be greater than zero.' });
    }
    if (!Number.isFinite(parsedSaved) || parsedSaved < 0) {
      return res.status(400).json({ success: false, message: 'Saved amount cannot be negative.' });
    }

    const parsedDate = new Date(targetDate);
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ success: false, message: 'Please provide a valid target date.' });
    }

    const resolvedIconType = iconType || 'shield';

    const goal = await SavingsGoal.create({
      user: req.user.id,
      name: name.trim(),
      targetAmount: parsedTarget,
      savedAmount: parsedSaved,
      targetDate: parsedDate,
      iconType: resolvedIconType,
      icon: icon || ICON_MAP[resolvedIconType] || '🎯',
      category: category || 'General',
      isCompleted: parsedSaved >= parsedTarget,
    });

    res.status(201).json({
      success: true,
      data: goal,
      message: 'Savings goal created successfully.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a savings goal
// @route   PUT /api/goals/:id
// @access  Private
exports.updateGoal = async (req, res, next) => {
  try {
    const goal = await SavingsGoal.findById(req.params.id);

    if (!goal) {
      return res.status(404).json({ success: false, message: 'Savings goal not found.' });
    }

    if (goal.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    const { name, targetAmount, savedAmount, targetDate, icon, iconType, category, isCompleted } = req.body;

    if (name && name.trim()) goal.name = name.trim();
    if (targetAmount !== undefined) {
      const parsedTarget = parseFloat(targetAmount);
      if (!Number.isFinite(parsedTarget) || parsedTarget <= 0) {
        return res.status(400).json({ success: false, message: 'Target amount must be greater than zero.' });
      }
      goal.targetAmount = parsedTarget;
    }
    if (savedAmount !== undefined) {
      const parsedSaved = parseFloat(savedAmount);
      if (!Number.isFinite(parsedSaved) || parsedSaved < 0) {
        return res.status(400).json({ success: false, message: 'Saved amount cannot be negative.' });
      }
      goal.savedAmount = parsedSaved;
    }
    if (targetDate) {
      const parsedDate = new Date(targetDate);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Invalid target date.' });
      }
      goal.targetDate = parsedDate;
    }
    if (iconType) {
      goal.iconType = iconType;
      if (!icon) goal.icon = ICON_MAP[iconType] || goal.icon;
    }
    if (icon) goal.icon = icon;
    if (category) goal.category = category;

    if (isCompleted !== undefined) {
      goal.isCompleted = Boolean(isCompleted);
    } else {
      goal.isCompleted = goal.savedAmount >= goal.targetAmount;
    }

    await goal.save();

    res.status(200).json({
      success: true,
      data: goal,
      message: 'Savings goal updated.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Add money to savings goal (optionally recording a transfer transaction to keep Net Worth balanced)
// @route   PATCH /api/goals/:id/add-money
// @access  Private
exports.addMoneyToGoal = async (req, res, next) => {
  try {
    const { amount, recordTransaction = false } = req.body;
    const addedAmount = parseFloat(amount);

    if (!Number.isFinite(addedAmount) || addedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid deposit amount greater than zero.',
      });
    }

    const goal = await SavingsGoal.findById(req.params.id);

    if (!goal) {
      return res.status(404).json({ success: false, message: 'Goal not found.' });
    }

    if (goal.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    goal.savedAmount += addedAmount;
    goal.isCompleted = goal.savedAmount >= goal.targetAmount;

    await goal.save();

    let createdTransaction = null;
    if (recordTransaction) {
      createdTransaction = await Transaction.create({
        user: req.user.id,
        type: 'expense',
        source: `Goal Deposit: ${goal.name}`,
        category: 'Savings',
        amount: addedAmount,
        date: new Date(),
        notes: `Transferred to savings goal "${goal.name}"`,
      });
    }

    res.status(200).json({
      success: true,
      data: goal,
      transaction: createdTransaction,
      addedAmount,
      message: `Added ${addedAmount.toLocaleString('en-IN')} to "${goal.name}".`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a savings goal
// @route   DELETE /api/goals/:id
// @access  Private
exports.deleteGoal = async (req, res, next) => {
  try {
    const goal = await SavingsGoal.findById(req.params.id);

    if (!goal) {
      return res.status(404).json({ success: false, message: 'Savings goal not found.' });
    }

    if (goal.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    await goal.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Goal deleted successfully.',
      data: {},
    });
  } catch (error) {
    next(error);
  }
};
