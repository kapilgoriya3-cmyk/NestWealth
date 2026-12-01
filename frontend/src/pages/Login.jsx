import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, AlertCircle, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Common/Toast';
import Modal from '../components/Common/Modal';
import GoogleSignInButton from '../components/Common/GoogleSignInButton';
import { authAPI } from '../services/api';

const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot / Reset Password Modal
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetStep, setResetStep] = useState('request'); // 'request' | 'confirm'
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetLoading, setResetLoading] = useState(false);

  const { login, googleLogin } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please provide both email and password.');
      return;
    }

    setLoading(true);
    const result = await login(email.trim(), password, rememberMe);
    setLoading(false);

    if (result.success) {
      toast.success(`Welcome back, ${result.user?.name || 'User'}!`);
      navigate('/');
    } else {
      setError(result.message);
      toast.error(result.message);
    }
  };

  const handleGoogleCredential = async (credential) => {
    setError('');
    setLoading(true);
    const result = await googleLogin(credential, rememberMe);
    setLoading(false);

    if (result.success) {
      toast.success(`Welcome, ${result.user?.name || 'User'}!`);
      navigate('/');
    } else {
      setError(result.message);
      toast.error(result.message);
    }
  };

  const handleForgotPassword = (e) => {
    e.preventDefault();
    setResetEmail(email.trim());
    setResetToken('');
    setResetNewPassword('');
    setResetStep('request');
    setResetModalOpen(true);
  };

  const handleRequestReset = async (e) => {
    e.preventDefault();
    if (!resetEmail.trim()) return;
    setResetLoading(true);
    try {
      const res = await authAPI.forgotPassword(resetEmail.trim());
      toast.success(res.data?.message || 'Reset token generated.');
      if (res.data?.resetToken) {
        setResetToken(res.data.resetToken);
      }
      setResetStep('confirm');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to initiate password reset.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleConfirmReset = async (e) => {
    e.preventDefault();
    if (!resetToken.trim() || resetNewPassword.length < 6) {
      toast.error('Please enter the reset token and a password of at least 6 characters.');
      return;
    }
    setResetLoading(true);
    try {
      const res = await authAPI.resetPassword({
        token: resetToken.trim(),
        newPassword: resetNewPassword,
      });
      toast.success(res.data?.message || 'Password reset successful!');
      setResetModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Invalid or expired reset token.');
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className="auth-container">
      {/* Left Branding Hero Section */}
      <div className="auth-hero">
        <div className="auth-hero-brand">
          <span className="brand-icon">▥</span>
          <span>NestWealth</span>
        </div>

        <h1>
          Build Better Habits.
          <br />
          Grow Your Wealth.
        </h1>

        <p>
          Track your income, expenses, savings and investments — all in one place.
        </p>

        <div className="auth-art-container">
          <div className="auth-art-icon">🌱</div>
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#34D399' }}>
              Financial Discipline
            </div>
            <div style={{ fontSize: '11px', color: '#D1FAE5' }}>
              Small steps today, big wealth tomorrow ↗
            </div>
          </div>
          <div style={{ marginLeft: 'auto', fontSize: '24px' }}>💰</div>
        </div>
      </div>

      {/* Right Login Form Section */}
      <div className="auth-form-side">
        <div className="auth-card">
          <h2>Welcome Back</h2>
          <p className="auth-subtitle">Sign in to your account to continue</p>

          {error && (
            <div
              style={{
                backgroundColor: '#FEE2E2',
                color: '#DC2626',
                padding: '10px 14px',
                borderRadius: 'var(--radius-sm)',
                fontSize: '12px',
                marginBottom: '16px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                border: '1px solid #FCA5A5',
              }}
            >
              <AlertCircle size={15} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label>Email Address</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="email"
                  className="form-input"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  style={{ paddingLeft: '32px' }}
                  disabled={loading}
                  autoComplete="email"
                />
                <Mail
                  size={14}
                  color="#94A3B8"
                  style={{ position: 'absolute', left: '10px', top: '12px' }}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{ paddingLeft: '32px', paddingRight: '34px' }}
                  disabled={loading}
                  autoComplete="current-password"
                />
                <Lock
                  size={14}
                  color="#94A3B8"
                  style={{ position: 'absolute', left: '10px', top: '12px' }}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '10px',
                    background: 'none',
                    border: 'none',
                    color: '#94A3B8',
                    cursor: 'pointer',
                  }}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="auth-extra-links">
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Remember me</span>
              </label>
              <a
                href="#forgot"
                onClick={handleForgotPassword}
                className="auth-link"
              >
                Forgot password?
              </a>
            </div>

            <button
              type="submit"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '11px' }}
              disabled={loading}
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>
          </form>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              margin: '14px 0',
              color: '#94A3B8',
              fontSize: '11px',
              textTransform: 'uppercase',
              letterSpacing: '0.5px',
            }}
          >
            <div style={{ flex: 1, height: '1px', backgroundColor: '#E2E8F0' }} />
            <span>or</span>
            <div style={{ flex: 1, height: '1px', backgroundColor: '#E2E8F0' }} />
          </div>

          <GoogleSignInButton
            disabled={loading}
            onCredential={handleGoogleCredential}
          />

          <div className="auth-switch-prompt">
            Don't have an account?{' '}
            <Link to="/register" className="auth-link">
              Sign Up
            </Link>
          </div>
        </div>
      </div>

      <Modal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
        title="Reset Password"
      >
        {resetStep === 'request' ? (
          <form onSubmit={handleRequestReset}>
            <div className="form-group">
              <label>Registered Email Address</label>
              <input
                type="email"
                className="form-input"
                placeholder="name@example.com"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                required
              />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setResetModalOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={resetLoading}>
                <KeyRound size={14} />
                <span>{resetLoading ? 'Generating...' : 'Send Reset Token'}</span>
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleConfirmReset}>
            <div className="form-group">
              <label>Reset Token</label>
              <input
                type="text"
                className="form-input"
                placeholder="Paste your reset token"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label>New Password (min 6 characters)</label>
              <input
                type="password"
                className="form-input"
                placeholder="Enter new password"
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                minLength={6}
                required
              />
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setResetStep('request')}
              >
                Back
              </button>
              <button type="submit" className="btn-primary" disabled={resetLoading}>
                {resetLoading ? 'Resetting...' : 'Update Password'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};

export default Login;
