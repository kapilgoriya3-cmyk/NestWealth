import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Wallet,
  TrendingDown,
  PiggyBank,
  Sparkles,
  Briefcase,
  Utensils,
  Car,
  TrendingUp,
  AlertTriangle,
} from 'lucide-react';
import StatCard from '../components/StatCard';
import WealthGrowthChart from '../components/Charts/WealthGrowthChart';
import { LoadingSpinner, EmptyState } from '../components/Common/EmptyState';
import { dashboardAPI, budgetsAPI } from '../services/api';
import { formatCurrency, formatDate } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';

const Dashboard = () => {
  const navigate = useNavigate();
  const { currency, user } = useAuth();

  const [summary, setSummary] = useState({
    totalIncome: 0,
    totalExpenses: 0,
    totalSavings: 0,
    netWorth: 0,
    incomeTrend: '0% this month',
    expensesTrend: '0% this month',
    savingsTrend: '0% this month',
    netWorthTrend: '0% this month',
    growthChart: [],
    maxNetWorth: 0,
    hasRecords: false,
  });

  const [recentTransactions, setRecentTransactions] = useState([]);
  const [budgetAlerts, setBudgetAlerts] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = useCallback(async () => {
    try {
      const [sumRes, txRes, budgetRes] = await Promise.allSettled([
        dashboardAPI.getSummary(),
        dashboardAPI.getRecentTransactions(),
        budgetsAPI.getAll(),
      ]);

      if (sumRes.status === 'fulfilled' && sumRes.value.data?.data) {
        setSummary(sumRes.value.data.data);
      }

      if (txRes.status === 'fulfilled' && txRes.value.data?.data) {
        setRecentTransactions(txRes.value.data.data);
      }

      if (budgetRes.status === 'fulfilled' && Array.isArray(budgetRes.value.data?.data)) {
        const flagged = budgetRes.value.data.data.filter((b) => b.percentage >= 80);
        setBudgetAlerts(flagged);
      }
    } catch (err) {
      console.error('Error fetching dashboard records:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();

    const handleTransactionUpdate = () => {
      fetchDashboardData();
    };

    window.addEventListener('nestwealth:transaction-updated', handleTransactionUpdate);
    return () => {
      window.removeEventListener('nestwealth:transaction-updated', handleTransactionUpdate);
    };
  }, [fetchDashboardData]);

  const getTransactionIcon = (source, type, category) => {
    const s = `${source || ''} ${category || ''}`.toLowerCase();
    if (type === 'income' || s.includes('salary') || s.includes('job')) {
      return <Briefcase size={16} />;
    }
    if (s.includes('food') || s.includes('dining') || s.includes('restaurant')) {
      return <Utensils size={16} />;
    }
    if (s.includes('transport') || s.includes('fuel') || s.includes('metro') || s.includes('car')) {
      return <Car size={16} />;
    }
    return <TrendingUp size={16} />;
  };

  const getToneClass = (source, type, category) => {
    if (type === 'income') return 'tone-green';
    const s = `${source || ''} ${category || ''}`.toLowerCase();
    if (s.includes('food')) return 'tone-red';
    if (s.includes('transport')) return 'tone-blue';
    return 'tone-purple';
  };

  if (loading) {
    return (
      <div style={{ minHeight: '380px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LoadingSpinner text="Fetching financial records from database..." />
      </div>
    );
  }

  const showBudgetBanner = user?.preferences?.budgetAlerts !== false && budgetAlerts.length > 0;

  return (
    <div>
      {showBudgetBanner && (
        <div
          style={{
            backgroundColor: '#FFFBEB',
            border: '1px solid #FDE68A',
            borderRadius: '10px',
            padding: '12px 16px',
            marginBottom: '18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#92400E', fontSize: '12.5px' }}>
            <AlertTriangle size={16} color="#D97706" />
            <span>
              <strong>Budget Alert:</strong>{' '}
              {budgetAlerts
                .map((b) => `${b.category} (${b.percentage}% used)`)
                .join(', ')}
            </span>
          </div>
          <Link to="/budgets" className="panel-link" style={{ fontSize: '12px' }}>
            Review Budgets →
          </Link>
        </div>
      )}

      {/* 4 Financial Summary Cards */}
      <div className="stats-grid">
        <StatCard
          title="Total Income"
          amount={formatCurrency(summary.totalIncome, currency)}
          trend={summary.incomeTrend}
          tone="green"
          icon={<Wallet size={16} />}
        />
        <StatCard
          title="Total Expenses"
          amount={formatCurrency(summary.totalExpenses, currency)}
          trend={summary.expensesTrend}
          tone="red"
          icon={<TrendingDown size={16} />}
        />
        <StatCard
          title="Total Savings"
          amount={formatCurrency(summary.totalSavings, currency)}
          trend={summary.savingsTrend}
          tone="blue"
          icon={<PiggyBank size={16} />}
        />
        <StatCard
          title="Net Worth"
          amount={formatCurrency(summary.netWorth, currency)}
          trend={summary.netWorthTrend}
          tone="purple"
          icon={<Sparkles size={16} />}
        />
      </div>

      {/* Main 2-Column Panels */}
      <div className="panels-grid">
        {/* Left Panel: Wealth Growth Chart */}
        <div className="card-panel">
          <div className="panel-header">
            <h3 className="panel-title">Wealth Growth (Last 6 Months)</h3>
            <span style={{ fontSize: '11px', color: '#8291A1', fontWeight: 600 }}>
              {summary.maxNetWorth > 0
                ? `Peak: ${formatCurrency(summary.maxNetWorth, currency)}`
                : formatCurrency(summary.netWorth, currency)}
            </span>
          </div>

          {summary.growthChart && summary.growthChart.length > 0 ? (
            <WealthGrowthChart
              data={summary.growthChart}
              height={215}
              emptyMessage="No historical growth data found. Add transactions to see your wealth trajectory."
            />
          ) : (
            <div style={{ padding: '24px 0' }}>
              <EmptyState
                message="No financial history recorded yet."
                actionText="Add Income or Expense"
                onAction={() => navigate('/transactions')}
              />
            </div>
          )}
        </div>

        {/* Right Panel: Recent Transactions */}
        <div className="card-panel">
          <div className="panel-header">
            <h3 className="panel-title">Recent Transactions</h3>
            <Link to="/transactions" className="panel-link">
              View All
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div style={{ padding: '16px 0' }}>
              <EmptyState
                message="No recent transactions found in database."
                actionText="Add Transaction"
                onAction={() => navigate('/transactions')}
              />
            </div>
          ) : (
            <div className="recent-transactions-list">
              {recentTransactions.slice(0, 5).map((tx) => {
                const isIncome = tx.type === 'income';
                const toneClass = getToneClass(tx.source, tx.type, tx.category);
                return (
                  <div key={tx._id || tx.id} className="recent-tx-item">
                    <div className={`tx-cat-circle ${toneClass}`}>
                      {getTransactionIcon(tx.source, tx.type, tx.category)}
                    </div>
                    <div className="tx-meta">
                      <div className="tx-source">{tx.source}</div>
                      <div className="tx-date-sub">{formatDate(tx.date)}</div>
                    </div>
                    <div className={`tx-amount-col ${isIncome ? 'positive' : 'negative'}`}>
                      <div>
                        {isIncome ? '+ ' : '- '}
                        {formatCurrency(tx.amount, currency)}
                      </div>
                      <div className="tx-amount-sub">{tx.category || formatDate(tx.date)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
