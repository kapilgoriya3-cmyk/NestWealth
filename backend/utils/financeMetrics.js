/**
 * Shared financial calculation helpers for Dashboard and Wealth Analytics.
 */

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Format percentage change trend between current and previous period values.
 */
const calculateTrend = (current, previous, zeroSuffix = 'vs last month') => {
  if (previous === 0 && current === 0) return `0% ${zeroSuffix}`;
  if (previous === 0 && current > 0) return `+100% ${zeroSuffix}`;
  if (previous > 0 && current === 0) return `-100% ${zeroSuffix}`;
  const diff = current - previous;
  const pct = Math.round((diff / Math.abs(previous)) * 100);
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct}% vs last month`;
};

/**
 * Filter transactions by timeframe string ('30d', '6m', '1y', or human labels).
 */
const filterByTimeframe = (transactions, timeframe = '6m', now = new Date()) => {
  const tf = String(timeframe).toLowerCase();
  let startDate = null;

  if (tf === '30d' || tf.includes('30')) {
    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (tf === '1y' || tf.includes('year') || tf.includes('12')) {
    startDate = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
  } else if (tf === '6m' || tf.includes('6')) {
    startDate = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);
  }

  if (!startDate) return transactions;
  return transactions.filter((tx) => new Date(tx.date) >= startDate);
};

/**
 * Determine if a transaction represents an investment (checks both category and source).
 */
const isInvestmentTransaction = (tx) => {
  const cat = (tx.category || '').toLowerCase();
  const src = (tx.source || '').toLowerCase();
  return cat.includes('invest') || src.includes('invest') || src.includes('sip') || src.includes('mutual fund');
};

/**
 * Build monthly wealth history points over `monthCount` months ending at `endDate`.
 */
const buildMonthlyWealthHistory = (transactions, goals, monthCount = 6, endDate = new Date()) => {
  const history = [];

  for (let i = monthCount - 1; i >= 0; i--) {
    const d = new Date(endDate.getFullYear(), endDate.getMonth() - i, 1);
    const mYear = d.getFullYear();
    const mMonth = d.getMonth();

    const mStart = new Date(mYear, mMonth, 1, 0, 0, 0, 0);
    const mEnd = new Date(mYear, mMonth + 1, 0, 23, 59, 59, 999);

    const txsInMonth = transactions.filter((t) => {
      const td = new Date(t.date);
      return td >= mStart && td <= mEnd;
    });
    const txsUpToMonth = transactions.filter((t) => new Date(t.date) <= mEnd);

    const income = txsInMonth
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + t.amount, 0);
    const expenses = txsInMonth
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + t.amount, 0);

    const cumulativeNetCashflow = txsUpToMonth.reduce(
      (acc, t) => (t.type === 'income' ? acc + t.amount : acc - t.amount),
      0
    );

    const goalsSaved = goals
      .filter((g) => (g.createdAt ? new Date(g.createdAt) <= mEnd : true))
      .reduce((acc, g) => acc + (g.savedAmount || 0), 0);

    history.push({
      month: MONTH_NAMES[mMonth],
      year: mYear,
      netWorth: cumulativeNetCashflow + goalsSaved,
      income,
      expenses,
    });
  }

  return history;
};

/**
 * Compute asset allocation breakdown (Savings Goals, Investments, Liquid Cash).
 */
const computeAssetAllocation = (transactions, goals) => {
  const savingsFromGoals = goals.reduce((acc, g) => acc + (g.savedAmount || 0), 0);

  const totalInvestments = transactions
    .filter((tx) => isInvestmentTransaction(tx))
    .reduce((acc, t) => acc + t.amount, 0);

  const totalIncome = transactions
    .filter((t) => t.type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);
  const totalExpenses = transactions
    .filter((t) => t.type === 'expense')
    .reduce((acc, t) => acc + t.amount, 0);

  const netCash = Math.max(0, totalIncome - totalExpenses);
  const totalAssets = savingsFromGoals + totalInvestments + netCash;

  let allocation = [];

  if (totalAssets > 0) {
    allocation = [
      {
        name: 'Savings',
        amount: savingsFromGoals,
        value: Math.round((savingsFromGoals / totalAssets) * 100),
        color: '#0AA779',
      },
      {
        name: 'Investments',
        amount: totalInvestments,
        value: Math.round((totalInvestments / totalAssets) * 100),
        color: '#4389E8',
      },
      {
        name: 'Cash',
        amount: netCash,
        value: Math.round((netCash / totalAssets) * 100),
        color: '#F4B34D',
      },
    ].filter((item) => item.amount > 0);

    const sumPct = allocation.reduce((acc, i) => acc + i.value, 0);
    if (sumPct > 0 && allocation.length > 0) {
      allocation[0].value += 100 - sumPct;
    }
  }

  return { totalAssets, allocation };
};

module.exports = {
  MONTH_NAMES,
  calculateTrend,
  filterByTimeframe,
  isInvestmentTransaction,
  buildMonthlyWealthHistory,
  computeAssetAllocation,
};
