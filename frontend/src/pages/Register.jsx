import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, User, Phone, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Common/Toast';
import GoogleSignInButton from '../components/Common/GoogleSignInButton';
import BotanicalBackdrop from '../components/Common/BotanicalBackdrop';

const Register = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const { register, googleLogin } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const handleGoogleCredential = async (credential) => {
    setError('');
    setLoading(true);
    const result = await googleLogin(credential, true);
    setLoading(false);

    if (result.success) {
      toast.success('Signed in with Google! Welcome to NestWealth.');
      navigate('/');
    } else {
      setError(result.message);
      toast.error(result.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Please provide your full name.');
      return;
    }

    if (!email.trim()) {
      setError('Please provide a valid email address.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match. Please verify your password confirmation.');
      return;
    }

    setLoading(true);
    // Strict requirement: No role is passed. Backend forces role: 'user'
    const result = await register(name.trim(), email.trim(), password, phone.trim());
    setLoading(false);

    if (result.success) {
      toast.success('Account created successfully! Welcome to NestWealth.');
      navigate('/');
    } else {
      setError(result.message);
      toast.error(result.message);
    }
  };

  return (
    <div className="auth-container">
      {/* Left Branding Hero */}
      <div className="auth-hero">
        <div className="auth-hero-brand">
          <span className="brand-icon">▥</span>
          <span>NestWealth</span>
        </div>

        <h1>
          Start Your
          <br />
          Wealth Journey.
        </h1>

        <p>
          Join thousands who are building disciplined financial habits, growing savings, and reaching life goals.
        </p>

        <div className="auth-art-container">
          <div className="auth-art-icon">📈</div>
          <div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#34D399' }}>
              Real-time Portfolio
            </div>
            <div style={{ fontSize: '11px', color: '#D1FAE5' }}>
              Track income, habits, and savings goals seamlessly.
            </div>
          </div>
        </div>
      </div>

      {/* Right Register Card */}
      <div className="auth-form-side">
        <BotanicalBackdrop variant="auth" />
        <div className="auth-card">
          <h2>Create Account</h2>
          <p className="auth-subtitle">Sign up to get started with NestWealth</p>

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
              <label>Full Name</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Kapil Goriya"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  style={{ paddingLeft: '32px' }}
                  disabled={loading}
                />
                <User
                  size={14}
                  color="#94A3B8"
                  style={{ position: 'absolute', left: '10px', top: '12px' }}
                />
              </div>
            </div>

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
              <label>Phone Number (Optional)</label>
              <div style={{ position: 'relative' }}>
                <input
                  type="tel"
                  className="form-input"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  style={{ paddingLeft: '32px' }}
                  disabled={loading}
                />
                <Phone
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
                  placeholder="At least 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{ paddingLeft: '32px', paddingRight: '34px' }}
                  disabled={loading}
                  autoComplete="new-password"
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

            <div className="form-group">
              <label>Confirm Password</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="form-input"
                  placeholder="Confirm your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  style={{ paddingLeft: '32px', paddingRight: '34px' }}
                  disabled={loading}
                  autoComplete="new-password"
                />
                <Lock
                  size={14}
                  color="#94A3B8"
                  style={{ position: 'absolute', left: '10px', top: '12px' }}
                />
                <button
                  type="button"
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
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
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn-primary"
              style={{ width: '100%', justifyContent: 'center', padding: '11px', marginTop: '14px' }}
              disabled={loading}
            >
              {loading ? 'Creating Account...' : 'Create Account'}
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
            Already have an account?{' '}
            <Link to="/login" className="auth-link">
              Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Register;
