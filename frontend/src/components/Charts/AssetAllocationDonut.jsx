import React from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
} from 'recharts';
import { formatCurrency } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';

const AssetAllocationDonut = ({
  data = [],
  centerAmount,
}) => {
  const { currency } = useAuth();
  const displayCenter = centerAmount || formatCurrency(0, currency);
  return (
    <div className="donut-container">
      <div style={{ position: 'relative', width: 160, height: 160 }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              formatter={(value, name) => [`${value}%`, name]}
              contentStyle={{
                backgroundColor: '#102A3D',
                borderRadius: '6px',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '11px',
              }}
              itemStyle={{ color: '#FFFFFF' }}
            />
            <Pie
              data={data}
              innerRadius={50}
              outerRadius={75}
              paddingAngle={3}
              dataKey="value"
            >
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <span style={{ fontSize: '12px', fontWeight: 750, color: '#172B4D' }}>
            {displayCenter}
          </span>
        </div>
      </div>

      <div className="donut-legend">
        {data.map((item) => (
          <div key={item.name} className="legend-item">
            <span
              className="legend-color-dot"
              style={{ backgroundColor: item.color }}
            />
            <span>{item.name}</span>
            <span style={{ marginLeft: 'auto', fontWeight: 600, color: '#172B4D' }}>
              {item.value}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default AssetAllocationDonut;
