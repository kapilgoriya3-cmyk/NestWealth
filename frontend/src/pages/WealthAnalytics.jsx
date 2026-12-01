import React, { useState, useEffect, useCallback } from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import WealthGrowthChart from '../components/Charts/WealthGrowthChart';
import AssetAllocationDonut from '../components/Charts/AssetAllocationDonut';
import { LoadingSpinner, EmptyState } from '../components/Common/EmptyState';
import { analyticsAPI } from '../services/api';
import { formatCurrency } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';

const TIMEFRAME_MAP = {
  'Last 30 Days': '30d',
  'Last 6 Months': '6m',
  'This Year': '1y',
};

const WealthAnalytics = () => {
  const { currency } = useAuth();
  const [activeTab, setActiveTab] = useState('net-worth'); // 'net-worth', 'income-expenses', 'asset-allocation'
  const [timeframe, setTimeframe] = useState('Last 6 Months');
  const [loading, setLoading] = useState(true);

  const [netWorthData, setNetWorthData] = useState({
    currentNetWorth: 0,
    trendPercentage: '0% vs last month',
    history: [],
  });

  const [assetAllocation, setAssetAllocation] = useState([]);
  const [totalAssets, setTotalAssets] = useState(0);

  const [overview, setOverview] = useState({
    income: 0,
    expenses: 0,
    savings: 0,
    ratios: { savingsRate: 0, expenseRatio: 0 },
    monthlyBreakdown: [],
    topCategories: [],
  });

  const fetchAnalytics = useCallback(async () => {
    try {
      setLoading(true);
      const tfParam = { timeframe: TIMEFRAME_MAP[timeframe] || '6m' };
      const [nwRes, assetRes, overRes] = await Promise.allSettled([
        analyticsAPI.getNetWorth(tfParam),
        analyticsAPI.getAssetAllocation(tfParam),
        analyticsAPI.getOverview(tfParam),
      ]);

      if (nwRes.status === 'fulfilled' && nwRes.value.data?.data) {
        const d = nwRes.value.data.data;
        setNetWorthData({
          currentNetWorth: d.currentNetWorth || 0,
          trendPercentage: d.trendPercentage || '0% vs last month',
          history: d.history?.map((h) => ({ month: h.month, netWorth: h.value })) || [],
        });
      }

      if (assetRes.status === 'fulfilled' && assetRes.value.data?.data) {
        setAssetAllocation(assetRes.value.data.data.allocation || []);
        setTotalAssets(assetRes.value.data.data.totalAssets || 0);
      }

      if (overRes.status === 'fulfilled' && overRes.value.data?.data) {
        setOverview(overRes.value.data.data);
      }
    } catch (err) {
      console.warn('Analytics fetch error:', err.message);
    } finally {
      setLoading(false);
    }
  }, [timeframe]);

  useEffect(() => {
    fetchAnalytics();

    const handleUpdate = () => fetchAnalytics();
    window.addEventListener('nestwealth:transaction-updated', handleUpdate);
    return () => {
      window.removeEventListener('nestwealth:transaction-updated', handleUpdate);
    };
  }, [fetchAnalytics]);

  const incomeMax = Math.max(overview.income, overview.expenses, overview.savings, 1);
  const incomePct = overview.income > 0 ? Math.round((overview.income / incomeMax) * 92) : 0;
  const expensePct = overview.expenses > 0 ? Math.round((overview.expenses / incomeMax) * 92) : 0;
  const savingsPct = overview.savings > 0 ? Math.round((overview.savings / incomeMax) * 92) : 0;

  const isNegativeTrend =
    netWorthData.trendPercentage.includes('-') ||
    netWorthData.trendPercentage.toLowerCase().includes('down');

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div className="page-header-info">
          <h2>Wealth Analytics</h2>
          <p>Track your financial growth and portfolio insights across timeframes.</p>
        </div>

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: '150px' }}
          value={timeframe}
          onChange={(e) => setTimeframe(e.target.value)}
          aria-label="Analytics timeframe"
        >
          <option value="Last 6 Months">Last 6 Months</option>
          <option value="Last 30 Days">Last 30 Days</option>
          <option value="This Year">This Year</option>
        </select>
      </div>

      {/* Tabs */}
      <div className="tabs-nav">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'net-worth' ? 'active' : ''}`}
          onClick={() => setActiveTab('net-worth')}
        >
          Net Worth
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'income-expenses' ? 'active' : ''}`}
          onClick={() => setActiveTab('income-expenses')}
        >
          Income vs Expenses
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'asset-allocation' ? 'active' : ''}`}
          onClick={() => setActiveTab('asset-allocation')}
        >
          Asset Allocation
        </button>
      </div>

      {loading ? (
        <LoadingSpinner text="Computing analytics from database..." />
      ) : (
        <>
          {activeTab === 'net-worth' && (
            <>
              <div className="analytics-grid" style={{ marginBottom: '18px' }}>
                <div className="card-panel">
                  <h3 className="panel-title">Net Worth ({timeframe})</h3>
                  <div className="big-stat-number">
                    {formatCurrency(netWorthData.currentNetWorth, currency)}
                  </div>
                  <div
                    className={`stat-trend ${isNegativeTrend ? 'negative' : 'positive'}`}
                    style={{ fontSize: '11px', marginBottom: '14px' }}
                  >
                    {isNegativeTrend ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}
                    <span>{netWorthData.trendPercentage}</span>
                  </div>

                  <WealthGrowthChart
                    data={netWorthData.history}
                    height={210}
                    emptyMessage="No historical net worth records recorded."
                  />
                </div>

                <div className="card-panel">
                  <h3 className="panel-title">Asset Allocation</h3>
                  {assetAllocation.length > 0 ? (
                    <AssetAllocationDonut
                      data={assetAllocation}
                      centerAmount={formatCurrency(totalAssets, currency)}
                    />
                  ) : (
                    <div style={{ padding: '30px 0', textAlign: 'center' }}>
                      <EmptyState message="No allocated assets recorded yet." />
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {activeTab === 'income-expenses' && (
            <div className="analytics-grid" style={{ marginBottom: '18px' }}>
              <div className="card-panel">
                <div className="panel-header">
                  <h3 className="panel-title">Monthly Income vs Expenses ({timeframe})</h3>
                  <span style={{ fontSize: '11px', color: '#0AA779', fontWeight: 600 }}>
                    Savings Rate: {overview.ratios?.savingsRate ?? 0}%
                  </span>
                </div>
                {overview.monthlyBreakdown && overview.monthlyBreakdown.length > 0 ? (
                  <div style={{ width: '100%', height: 240 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={overview.monthlyBreakdown}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EBF1F6" />
                        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8997A6', fontSize: 11 }} />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{ fill: '#8997A6', fontSize: 10 }}
                          tickFormatter={(val) => formatCurrency(val, currency)}
                        />
                        <Tooltip formatter={(val) => formatCurrency(val, currency)} />
                        <Legend />
                        <Bar dataKey="income" name="Income" fill="#10B981" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="expenses" name="Expenses" fill="#ED5B69" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState message="No transactions found in this timeframe." />
                )}
              </div>

              <div className="card-panel">
                <h3 className="panel-title" style={{ marginBottom: '14px' }}>
                  Top Expense Categories ({timeframe})
                </h3>
                {overview.topCategories && overview.topCategories.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {overview.topCategories.map((cat) => {
                      const pct =
                        overview.expenses > 0
                          ? Math.round((cat.amount / overview.expenses) * 100)
                          : 0;
                      return (
                        <div key={cat.category}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' }}>
                            <span style={{ fontWeight: 600, color: '#172B4D' }}>{cat.category}</span>
                            <span style={{ color: '#64748B' }}>
                              {formatCurrency(cat.amount, currency)} ({pct}%)
                            </span>
                          </div>
                          <div className="bar-track" style={{ height: '8px' }}>
                            <div
                              className="bar-fill"
                              style={{
                                width: `${pct}%`,
                                background: 'linear-gradient(90deg, #4389E8, #8B68EB)',
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <EmptyState message="No expense categories recorded in this period." />
                )}
              </div>
            </div>
          )}

          {activeTab === 'asset-allocation' && (
            <div className="analytics-grid" style={{ marginBottom: '18px' }}>
              <div className="card-panel">
                <h3 className="panel-title">Portfolio Breakdown ({timeframe})</h3>
                {assetAllocation.length > 0 ? (
                  <AssetAllocationDonut
                    data={assetAllocation}
                    centerAmount={formatCurrency(totalAssets, currency)}
                  />
                ) : (
                  <EmptyState message="No allocated assets recorded yet." />
                )}
              </div>

              <div className="card-panel">
                <h3 className="panel-title" style={{ marginBottom: '14px' }}>
                  Asset Amounts
                </h3>
                {assetAllocation.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {assetAllocation.map((item) => (
                      <div
                        key={item.name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '12px 14px',
                          backgroundColor: '#F8FAFC',
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span
                            className="legend-color-dot"
                            style={{ backgroundColor: item.color }}
                          />
                          <span style={{ fontWeight: 600, fontSize: '13px', color: '#172B4D' }}>
                            {item.name}
                          </span>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 700, fontSize: '13.5px', color: '#172B4D' }}>
                            {formatCurrency(item.amount, currency)}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>{item.value}% of total</div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <EmptyState message="Add savings goals, investments, or income to see asset breakdown." />
                )}
              </div>
            </div>
          )}

          {/* Summary Financial Overview Card */}
          <div className="card-panel">
            <h3 className="panel-title" style={{ marginBottom: '16px' }}>
              Financial Overview ({timeframe})
            </h3>

            <div className="monthly-bars-list">
              <div className="bar-overview-row">
                <span className="bar-overview-label">Income</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${incomePct}%`,
                      background: 'linear-gradient(90deg, #1389BD, #0AA779)',
                    }}
                  />
                </div>
                <span className="bar-amount-val">{formatCurrency(overview.income, currency)}</span>
              </div>

              <div className="bar-overview-row">
                <span className="bar-overview-label">Expenses</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${expensePct}%`,
                      background: 'linear-gradient(90deg, #ED5B69, #FF9A75)',
                    }}
                  />
                </div>
                <span className="bar-amount-val">{formatCurrency(overview.expenses, currency)}</span>
              </div>

              <div className="bar-overview-row">
                <span className="bar-overview-label">Savings</span>
                <div className="bar-track">
                  <div
                    className="bar-fill"
                    style={{
                      width: `${savingsPct}%`,
                      background: 'linear-gradient(90deg, #0AA779, #63C99E)',
                    }}
                  />
                </div>
                <span className="bar-amount-val">{formatCurrency(overview.savings, currency)}</span>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default WealthAnalytics;
