const Transaction = require('../models/Transaction');
const SavingsGoal = require('../models/SavingsGoal');
const { calculateTrend, buildMonthlyWealthHistory } = require('../utils/financeMetrics');

// @desc    Get dashboard summary cards and 6-month wealth growth chart
// @route   GET /api/dashboard/summary
// @access  Private
exports.getDashboardSummary = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const [transactions, goals] = await Promise.all([
      Transaction.find({ user: userId }).sort({ date: 1 }),
      SavingsGoal.find({ user: userId }),
    ]);

    const hasRecords = transactions.length > 0 || goals.length > 0;

    let totalIncome = 0;
    let totalExpenses = 0;

    transactions.forEach((tx) => {
      if (tx.type === 'income') totalIncome += tx.amount;
      else if (tx.type === 'expense') totalExpenses += tx.amount;
    });

    const totalSavingsInGoals = goals.reduce((acc, g) => acc + (g.savedAmount || 0), 0);
    const netCashflow = totalIncome - totalExpenses;
    const calculatedSavings = totalSavingsInGoals > 0 ? totalSavingsInGoals : Math.max(0, netCashflow);
    const netWorth = netCashflow + totalSavingsInGoals;

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    const startOfCurrentMonth = new Date(currentYear, currentMonth, 1, 0, 0, 0, 0);
    const endOfCurrentMonth = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59, 999);
    const startOfPrevMonth = new Date(currentYear, currentMonth - 1, 1, 0, 0, 0, 0);
    const endOfPrevMonth = new Date(currentYear, currentMonth, 0, 23, 59, 59, 999);

    let compCurrentTxs = transactions.filter(
      (tx) => tx.date >= startOfCurrentMonth && tx.date <= endOfCurrentMonth
    );
    let compPrevTxs = transactions.filter(
      (tx) => tx.date >= startOfPrevMonth && tx.date <= endOfPrevMonth
    );

    if (transactions.length > 0 && compCurrentTxs.length === 0) {
      const latestDate = new Date(transactions[transactions.length - 1].date);
      const lYear = latestDate.getFullYear();
      const lMonth = latestDate.getMonth();

      const startLatest = new Date(lYear, lMonth, 1, 0, 0, 0, 0);
      const endLatest = new Date(lYear, lMonth + 1, 0, 23, 59, 59, 999);
      const startLatestPrev = new Date(lYear, lMonth - 1, 1, 0, 0, 0, 0);
      const endLatestPrev = new Date(lYear, lMonth, 0, 23, 59, 59, 999);

      compCurrentTxs = transactions.filter((tx) => tx.date >= startLatest && tx.date <= endLatest);
      compPrevTxs = transactions.filter((tx) => tx.date >= startLatestPrev && tx.date <= endLatestPrev);
    }

    const currentIncome = compCurrentTxs
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);
    const prevIncome = compPrevTxs
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);

    const currentExpenses = compCurrentTxs
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);
    const prevExpenses = compPrevTxs
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);

    const currentSavings = Math.max(0, currentIncome - currentExpenses);
    const prevSavings = Math.max(0, prevIncome - prevExpenses);

    const incomeTrend = hasRecords ? calculateTrend(currentIncome, prevIncome, 'this month') : 'No records yet';
    const expensesTrend = hasRecords ? calculateTrend(currentExpenses, prevExpenses, 'this month') : 'No records yet';
    const savingsTrend = hasRecords ? calculateTrend(currentSavings, prevSavings, 'this month') : 'No records yet';

    const endCompDate =
      compCurrentTxs.length > 0
        ? new Date(compCurrentTxs[compCurrentTxs.length - 1].date)
        : endOfCurrentMonth;
    const endPrevDate =
      compPrevTxs.length > 0
        ? new Date(compPrevTxs[compPrevTxs.length - 1].date)
        : endOfPrevMonth;

    const netWorthCurrent =
      transactions
        .filter((t) => t.date <= endCompDate)
        .reduce((acc, t) => (t.type === 'income' ? acc + t.amount : acc - t.amount), 0) +
      totalSavingsInGoals;

    const netWorthPrev =
      transactions
        .filter((t) => t.date <= endPrevDate)
        .reduce((acc, t) => (t.type === 'income' ? acc + t.amount : acc - t.amount), 0) +
      totalSavingsInGoals;

    const netWorthTrend = hasRecords ? calculateTrend(netWorthCurrent, netWorthPrev, 'this month') : 'No records yet';

    let endChartDate = now;
    if (transactions.length > 0) {
      const latestDate = new Date(transactions[transactions.length - 1].date);
      if (latestDate > now) endChartDate = latestDate;
    }

    const growthChart = buildMonthlyWealthHistory(transactions, goals, 6, endChartDate);
    const maxNetWorth = Math.max(...growthChart.map((g) => g.netWorth), netWorth, 0);

    res.status(200).json({
      success: true,
      data: {
        totalIncome,
        totalExpenses,
        totalSavings: calculatedSavings,
        netWorth,
        incomeTrend,
        expensesTrend,
        savingsTrend,
        netWorthTrend,
        growthChart,
        maxNetWorth,
        hasRecords,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get recent transactions for dashboard widget
// @route   GET /api/dashboard/recent-transactions
// @access  Private
exports.getRecentTransactions = async (req, res, next) => {
  try {
    const transactions = await Transaction.find({ user: req.user.id })
      .sort({ date: -1, createdAt: -1 })
      .limit(6);

    res.status(200).json({
      success: true,
      count: transactions.length,
      data: transactions,
    });
  } catch (error) {
    next(error);
  }
};
