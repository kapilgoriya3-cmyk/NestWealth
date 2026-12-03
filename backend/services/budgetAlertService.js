const mongoose = require('mongoose');
const Budget = require('../models/Budget');
const Transaction = require('../models/Transaction');
const {
  dispatchUserNotification,
  formatNotificationCurrency,
  loadUserForNotification,
} = require('./notificationDispatcher');

const canQueryBudgetOrTx = (Model, methodName) =>
  mongoose.connection.readyState === 1 || Model[methodName] !== mongoose.Model[methodName];

/**
 * Evaluate monthly budget thresholds (80% warning, 100% exceeded) for a user's
 * expense category & date, or for a specific newly created/updated budget document.
 * Isolates all failures so calling financial operations never break.
 */
const evaluateBudgetAlerts = async ({
  userId,
  budget = null,
  category = '',
  date = null,
  preloadedUser = null,
}) => {
  try {
    if (!userId) {
      return { checked: 0, alerted: 0 };
    }

    let targetMonth;
    let targetYear;
    let normalizedCategory;
    let matchingBudgets = [];

    if (budget) {
      targetMonth = Number(budget.month);
      targetYear = Number(budget.year);
      normalizedCategory = String(budget.category || '').trim().toLowerCase();
      if (!normalizedCategory || !Number.isFinite(targetMonth) || !Number.isFinite(targetYear)) {
        return { checked: 0, alerted: 0 };
      }
      matchingBudgets = [budget];
    } else {
      normalizedCategory = String(category || '').trim().toLowerCase();
      if (!normalizedCategory) {
        return { checked: 0, alerted: 0 };
      }

      const targetDate = date ? new Date(date) : new Date();
      if (Number.isNaN(targetDate.getTime())) {
        return { checked: 0, alerted: 0 };
      }

      targetMonth = targetDate.getMonth() + 1;
      targetYear = targetDate.getFullYear();

      if (!canQueryBudgetOrTx(Budget, 'find')) {
        return { checked: 0, alerted: 0 };
      }

      const monthBudgets = await Budget.find({
        user: userId,
        month: targetMonth,
        year: targetYear,
      });

      matchingBudgets = (monthBudgets || []).filter(
        (b) => String(b.category || '').trim().toLowerCase() === normalizedCategory
      );
    }

    if (matchingBudgets.length === 0 || !canQueryBudgetOrTx(Transaction, 'find')) {
      return { checked: 0, alerted: 0 };
    }

    const startOfMonth = new Date(targetYear, targetMonth - 1, 1, 0, 0, 0, 0);
    const endOfMonth = new Date(targetYear, targetMonth, 0, 23, 59, 59, 999);

    const expenses = await Transaction.find({
      user: userId,
      type: 'expense',
      date: { $gte: startOfMonth, $lte: endOfMonth },
    });

    const spent = (expenses || []).reduce((sum, tx) => {
      const txCategory = String(tx.category || 'Others').trim().toLowerCase();
      if (txCategory === normalizedCategory) {
        return sum + (Number(tx.amount) || 0);
      }
      return sum;
    }, 0);

    const periodKey = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
    const resolvedUser = preloadedUser || (await loadUserForNotification(userId));
    const currency = resolvedUser?.currency || 'INR';

    let alerted = 0;
    for (const targetBudget of matchingBudgets) {
      const limit = Number(targetBudget.monthlyLimit);
      if (!Number.isFinite(limit) || limit <= 0) continue;

      const percentage = Math.round((spent / limit) * 100);
      if (percentage < 80) continue;

      const isExceeded = percentage >= 100;
      const thresholdKey = isExceeded ? 'exceeded_100' : 'warning_80';
      const title = isExceeded
        ? `Budget Exceeded: ${targetBudget.category}`
        : `Budget Warning (${percentage}%): ${targetBudget.category}`;
      const spentFormatted = formatNotificationCurrency(spent, currency);
      const limitFormatted = formatNotificationCurrency(limit, currency);
      const message = isExceeded
        ? `You have spent ${spentFormatted} (${percentage}%) of your ${limitFormatted} ${targetBudget.category} budget for ${periodKey}.`
        : `You have used ${percentage}% (${spentFormatted} of ${limitFormatted}) of your ${targetBudget.category} budget for ${periodKey}.`;

      const result = await dispatchUserNotification({
        userId,
        title,
        message,
        type: 'budget',
        actionUrl: '/budgets',
        sourceType: 'budget',
        sourceId: targetBudget._id,
        dedupeKey: `budget:${targetBudget._id}:${periodKey}:${thresholdKey}`,
        preferenceKey: 'pushBudgetAlerts',
        preloadedUser: resolvedUser,
      });

      if (result.created) {
        alerted += 1;
      }
    }

    return { checked: matchingBudgets.length, alerted };
  } catch (err) {
    console.warn('Budget alert evaluation warning:', err.message);
    return { checked: 0, alerted: 0, error: err.message };
  }
};

module.exports = {
  evaluateBudgetAlerts,
};

