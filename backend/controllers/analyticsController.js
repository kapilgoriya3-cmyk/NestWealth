const Transaction = require('../models/Transaction');
const SavingsGoal = require('../models/SavingsGoal');
const {
  calculateTrend,
  filterByTimeframe,
  buildMonthlyWealthHistory,
  computeAssetAllocation,
} = require('../utils/financeMetrics');

const resolveMonthCount = (timeframe = '6m') => {
  const tf = String(timeframe).toLowerCase();
  if (tf === '30d' || tf.includes('30')) return 2;
  if (tf === '1y' || tf.includes('year') || tf.includes('12')) return 12;
  return 6;
};

// @desc    Get wealth analytics overview (Income vs Expenses vs Savings)
// @route   GET /api/analytics/overview?timeframe=6m|30d|1y
// @access  Private
exports.getAnalyticsOverview = async (req, res, next) => {
  try {
    const { timeframe = '6m' } = req.query;
    const [allTransactions, goals] = await Promise.all([
      Transaction.find({ user: req.user.id }).sort({ date: 1 }),
      SavingsGoal.find({ user: req.user.id }),
    ]);

    const transactions = filterByTimeframe(allTransactions, timeframe);

    let income = 0;
    let expenses = 0;
    const categoryExpenses = {};

    transactions.forEach((tx) => {
      if (tx.type === 'income') income += tx.amount;
      if (tx.type === 'expense') {
        expenses += tx.amount;
        const cat = tx.category || 'Others';
        categoryExpenses[cat] = (categoryExpenses[cat] || 0) + tx.amount;
      }
    });

    const savingsInGoals = goals.reduce((sum, g) => sum + (g.savedAmount || 0), 0);
    const savings = savingsInGoals > 0 ? savingsInGoals : Math.max(0, income - expenses);

    const monthCount = resolveMonthCount(timeframe);
    const monthlyBreakdown = buildMonthlyWealthHistory(allTransactions, goals, monthCount);

    const topCategories = Object.entries(categoryExpenses)
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    res.status(200).json({
      success: true,
      data: {
        timeframe,
        income,
        expenses,
        savings,
        ratios: {
          savingsRate: income > 0 ? Math.round((savings / income) * 100) : 0,
          expenseRatio: income > 0 ? Math.round((expenses / income) * 100) : 0,
        },
        monthlyBreakdown,
        topCategories,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get net worth analytics and historical trend
// @route   GET /api/analytics/net-worth?timeframe=6m|30d|1y
// @access  Private
exports.getNetWorthAnalytics = async (req, res, next) => {
  try {
    const { timeframe = '6m' } = req.query;
    const [transactions, goals] = await Promise.all([
      Transaction.find({ user: req.user.id }).sort({ date: 1 }),
      SavingsGoal.find({ user: req.user.id }),
    ]);

    const totalIncome = transactions.filter((t) => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
    const totalExpenses = transactions.filter((t) => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
    const goalsTotal = goals.reduce((acc, g) => acc + (g.savedAmount || 0), 0);
    const currentNetWorth = totalIncome - totalExpenses + goalsTotal;

    const monthCount = resolveMonthCount(timeframe);
    const monthlyHistory = buildMonthlyWealthHistory(transactions, goals, monthCount).map((m) => ({
      month: m.month,
      year: m.year,
      value: m.netWorth,
    }));

    const prevMonthVal = monthlyHistory.length >= 2 ? monthlyHistory[monthlyHistory.length - 2].value : 0;
    const trendPercentage = calculateTrend(currentNetWorth, prevMonthVal);

    res.status(200).json({
      success: true,
      data: {
        timeframe,
        currentNetWorth,
        trendPercentage,
        history: monthlyHistory,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get asset allocation breakdown
// @route   GET /api/analytics/asset-allocation?timeframe=6m|30d|1y
// @access  Private
exports.getAssetAllocation = async (req, res, next) => {
  try {
    const { timeframe = '6m' } = req.query;
    const [allTransactions, goals] = await Promise.all([
      Transaction.find({ user: req.user.id }),
      SavingsGoal.find({ user: req.user.id }),
    ]);

    const transactions = timeframe === 'all' ? allTransactions : filterByTimeframe(allTransactions, timeframe);
    const { totalAssets, allocation } = computeAssetAllocation(transactions, goals);

    res.status(200).json({
      success: true,
      data: {
        timeframe,
        totalAssets,
        allocation,
      },
    });
  } catch (error) {
    next(error);
  }
};
