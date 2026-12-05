import React from 'react';

export const EmptyState = ({ message = 'No records found', actionText, onAction }) => (
  <div className="botanical-empty-state">
    <div className="botanical-empty-badge" aria-hidden="true">
      <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M16 26V14M16 19C16 14 20.5 10 25.5 10.5C25 15.5 21 19.5 16 19ZM16 16C16 11.5 11.8 8 7 8.5C7.5 13 11.2 16.5 16 16Z"
          stroke="#10B981"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
    <p className="botanical-empty-message" style={{ marginBottom: actionText ? '14px' : '0' }}>
      {message}
    </p>
    {actionText && (
      <button type="button" className="btn-primary" onClick={onAction}>
        {actionText}
      </button>
    )}
  </div>
);

export const LoadingSpinner = ({ text = 'Loading...' }) => (
  <div
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 20px',
      color: '#10B981',
      gap: '12px',
    }}
  >
    <div
      style={{
        width: '32px',
        height: '32px',
        border: '3px solid #E8EFE5',
        borderTopColor: '#10B981',
        borderRadius: '50%',
        animation: 'spin 0.8s linear infinite',
      }}
    />
    <span style={{ fontSize: '12px', color: '#5D7082' }}>{text}</span>
    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
  </div>
);
