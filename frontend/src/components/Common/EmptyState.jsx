import React from 'react';

export const EmptyState = ({ message = 'No records found', actionText, onAction }) => (
  <div style={{ textAlign: 'center', padding: '36px 20px', color: '#718096' }}>
    <div style={{ fontSize: '36px', marginBottom: '10px' }}>🌱</div>
    <p style={{ fontSize: '13px', fontWeight: 500, marginBottom: actionText ? '14px' : '0' }}>{message}</p>
    {actionText && (
      <button className="btn-primary" onClick={onAction}>
        {actionText}
      </button>
    )}
  </div>
);

export const LoadingSpinner = ({ text = 'Loading...' }) => (
  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', color: '#10B981', gap: '12px' }}>
    <div style={{ width: '32px', height: '32px', border: '3px solid #E2E8F0', borderTopColor: '#10B981', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
    <span style={{ fontSize: '12px', color: '#718096' }}>{text}</span>
    <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
  </div>
);
