import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { formatCurrency, formatDate } from '../utils/formatters';
import { useAuth } from '../context/AuthContext';

const TransactionTable = ({ transactions = [], onEdit, onDelete }) => {
  const { currency } = useAuth();
  return (
    <div className="table-card">
      <div className="table-responsive">
        <table className="custom-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Source / Description</th>
              <th>Category</th>
              <th>Amount</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {transactions.map((tx) => {
              const isIncome = tx.type === 'income';
              return (
                <tr key={tx._id || tx.id}>
                  <td style={{ color: '#64748B' }}>{formatDate(tx.date)}</td>
                  <td>
                    <div style={{ fontWeight: 600, color: '#1E293B' }}>{tx.source}</div>
                    {tx.notes && (
                      <div style={{ fontSize: '11px', color: '#8291A1', marginTop: '2px', fontStyle: 'italic' }}>
                        {tx.notes}
                      </div>
                    )}
                  </td>
                  <td>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        backgroundColor: '#F1F5F9',
                        color: '#475569',
                        fontSize: '11px',
                        fontWeight: 500,
                      }}
                    >
                      {tx.category}
                    </span>
                  </td>
                  <td
                    style={{
                      fontWeight: 700,
                      color: isIncome ? '#0AA779' : '#ED5B69',
                    }}
                  >
                    {isIncome ? '+ ' : '- '}
                    {formatCurrency(tx.amount, currency)}
                  </td>
                  <td>
                    <div className="action-btns">
                      <button
                        type="button"
                        className="action-icon-btn"
                        onClick={() => onEdit(tx)}
                        title="Edit Transaction"
                        aria-label={`Edit ${tx.source}`}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="action-icon-btn delete"
                        onClick={() => onDelete(tx._id || tx.id)}
                        title="Delete Transaction"
                        aria-label={`Delete ${tx.source}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default TransactionTable;
