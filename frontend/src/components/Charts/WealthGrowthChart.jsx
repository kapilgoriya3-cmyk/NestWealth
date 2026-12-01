import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { formatCurrency } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';

const CustomTooltip = ({ active, payload, label, currency }) => {
  if (active && payload && payload.length) {
    const val = payload[0].value;
    return (
      <div
        style={{
          backgroundColor: '#102A3D',
          color: '#FFFFFF',
          padding: '8px 12px',
          borderRadius: '6px',
          fontSize: '11px',
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
        }}
      >
        <p style={{ fontWeight: 600, marginBottom: '2px' }}>{label}</p>
        <p style={{ color: val >= 0 ? '#34D399' : '#F87171', fontWeight: 700 }}>
          {formatCurrency(val, currency)}
        </p>
      </div>
    );
  }
  return null;
};

const WealthGrowthChart = ({ data = [], height = 210, emptyMessage = 'No financial history yet' }) => {
  const { currency } = useAuth();
  const hasData = Array.isArray(data) && data.length > 0;
  const hasNonZero = hasData && data.some((d) => d.netWorth !== 0 || d.income !== 0 || d.expenses !== 0);

  if (!hasData || (!hasNonZero && data.length === 0)) {
    return (
      <div
        style={{
          width: '100%',
          height,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#F8FAFC',
          borderRadius: '8px',
          border: '1px dashed #CBD5E1',
          color: '#8997A6',
          fontSize: '12px',
          gap: '6px',
        }}
      >
        <span style={{ fontSize: '20px' }}>📈</span>
        <span>{emptyMessage}</span>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 10, right: 10, left: -10, bottom: 0 }}
        >
          <defs>
            <linearGradient id="wealthGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#10B981" stopOpacity={0.25} />
              <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EBF1F6" />
          <XAxis
            dataKey="month"
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8997A6', fontSize: 11 }}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: '#8997A6', fontSize: 10 }}
            tickFormatter={(value) => formatCurrency(value, currency)}
            domain={['auto', 'auto']}
          />
          <Tooltip content={<CustomTooltip currency={currency} />} />
          <Area
            type="monotone"
            dataKey="netWorth"
            stroke="#10B981"
            strokeWidth={2.5}
            fillOpacity={1}
            fill="url(#wealthGradient)"
            dot={{ r: 3.5, fill: '#10B981', strokeWidth: 1, stroke: '#FFFFFF' }}
            activeDot={{ r: 5, fill: '#059669', strokeWidth: 2, stroke: '#FFFFFF' }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default WealthGrowthChart;
