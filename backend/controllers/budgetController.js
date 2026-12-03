const Budget = require('../models/Budget');
const Transaction = require('../models/Transaction');
const { evaluateBudgetAlerts } = require('../services/budgetAlertService');

// @desc    Get monthly budgets with live spending progress
// @route   GET /api/budgets?month=10&year=2026
// @access  Private
exports.getBudgets = async (req, res, next) => {
  try {
    const now = new Date();
    const month = Math.min(12, Math.max(1, parseInt(req.query.month, 10) || now.getMonth() + 1));
    const year = parseInt(req.query.year, 10) || now.getFullYear();

    const startOfMonth = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const endOfMonth = new Date(year, month, 0, 23, 59, 59, 999);

    const [budgets, expenses] = await Promise.all([
      Budget.find({ user: req.user.id, month, year }).sort({ category: 1 }),
      Transaction.find({
        user: req.user.id,
        type: 'expense',
        date: { $gte: startOfMonth, $lte: endOfMonth },
      }),
    ]);

    const spentByCategory = {};
    expenses.forEach((tx) => {
      const key = (tx.category || 'Others').trim().toLowerCase();
      spentByCategory[key] = (spentByCategory[key] || 0) + tx.amount;
    });

    const enriched = budgets.map((b) => {
      const spent = spentByCategory[b.category.trim().toLowerCase()] || 0;
      const percentage = Math.round((spent / b.monthlyLimit) * 100);
      return {
        ...b.toObject(),
        spent,
        remaining: Math.max(0, b.monthlyLimit - spent),
        overBy: Math.max(0, spent - b.monthlyLimit),
        percentage,
        status: percentage >= 100 ? 'exceeded' : percentage >= 80 ? 'warning' : 'healthy',
      };
    });

    res.status(200).json({
      success: true,
      month,
      year,
      count: enriched.length,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create or update a monthly budget for a category
// @route   POST /api/budgets
// @access  Private
exports.createOrUpdateBudget = async (req, res, next) => {
  try {
    const { category, monthlyLimit, month, year } = req.body;
    const now = new Date();

    if (!category || !category.trim() || monthlyLimit === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Please provide category and monthly limit.',
      });
    }

    const parsedLimit = parseFloat(monthlyLimit);
    if (!Number.isFinite(parsedLimit) || parsedLimit < 1) {
      return res.status(400).json({
        success: false,
        message: 'Monthly limit must be at least 1.',
      });
    }

    const targetMonth = Math.min(12, Math.max(1, parseInt(month, 10) || now.getMonth() + 1));
    const targetYear = parseInt(year, 10) || now.getFullYear();

    const budget = await Budget.findOneAndUpdate(
      {
        user: req.user.id,
        category: category.trim(),
        month: targetMonth,
        year: targetYear,
      },
      {
        $set: { monthlyLimit: parsedLimit },
      },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    await evaluateBudgetAlerts({ userId: req.user.id, budget });

    res.status(201).json({
      success: true,
      data: budget,
      message: `Budget saved for ${budget.category}.`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a budget
// @route   DELETE /api/budgets/:id
// @access  Private
exports.deleteBudget = async (req, res, next) => {
  try {
    const budget = await Budget.findById(req.params.id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found.' });
    }
    if (budget.user.toString() !== req.user.id) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    await budget.deleteOne();
    res.status(200).json({ success: true, message: 'Budget deleted.' });
  } catch (error) {
    next(error);
  }
};
