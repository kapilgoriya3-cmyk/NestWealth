import React from 'react';
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';

const StatCard = ({ title, amount, trend, icon, tone = 'green' }) => {
  const isNegative = trend && (trend.includes('-') || trend.toLowerCase().includes('down'));

  return (
    <div className="stat-card">
      <div className="stat-card-header">
        <span>{title}</span>
        <div className={`stat-icon-wrapper tone-${tone}`}>
          {icon}
        </div>
      </div>
      <div className="stat-amount">{amount}</div>
      <div className={`stat-trend ${isNegative ? 'negative' : 'positive'}`}>
        {isNegative ? <ArrowDownRight size={13} /> : <ArrowUpRight size={13} />}
        <span>{trend}</span>
      </div>
    </div>
  );
};

export default StatCard;
