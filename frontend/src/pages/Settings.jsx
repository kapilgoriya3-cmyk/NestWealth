import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  User,
  Mail,
  Phone,
  Sliders,
  Info,
  Save,
  CheckCircle2,
  DollarSign,
  AlertCircle,
  Lock,
  MessageSquare,
  Trash2,
  Image as ImageIcon,
  Send,
  Bell,
  BellOff,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Common/Toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import { settingsAPI, feedbackAPI, notificationsAPI } from '../services/api';
import {
  getPushOverview,
  enablePushNotifications,
  disablePushNotifications,
  sendTestPushNotification,
} from '../utils/pushNotifications';

const PUSH_PERMISSION_LABELS = {
  granted: 'Granted',
  denied: 'Blocked',
  default: 'Not Requested',
  unsupported: 'Unsupported',
};

const PUSH_CATEGORY_OPTIONS = [
  {
    key: 'pushPlannerReminders',
    title: 'Planner Reminders',
    description: 'Scheduled alerts for daily planner tasks, monthly goals, and weekly milestones.',
  },
  {
    key: 'pushSavingsGoals',
    title: 'Savings Goal Updates',
    description: 'Progress updates and completion alerts for your savings goals.',
  },
  {
    key: 'pushBudgetAlerts',
    title: 'Budget Alerts',
    description: 'Push warnings when category spending nears or exceeds your monthly budget.',
  },
  {
    key: 'pushTransactions',
    title: 'Transaction Notifications',
    description: 'Activity alerts for new income and expense entries.',
  },
];

const Settings = () => {
  const { user, updateUserProfile, refreshUser, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const validTabs = ['profile', 'preferences', 'security', 'support', 'info'];
  const tabParam = searchParams.get('tab');
  const activeTab = validTabs.includes(tabParam) ? tabParam : 'profile';

  const setActiveTab = (tab) => {
    setSearchParams({ tab });
  };

  // Profile State
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [avatar, setAvatar] = useState(user?.avatar || '');
  const [currency, setCurrency] = useState(user?.currency || 'INR');
  const [profileLoading, setProfileLoading] = useState(false);

  // Preferences State
  const [emailNotifications, setEmailNotifications] = useState(
    user?.preferences?.emailNotifications ?? true
  );
  const [weeklyDigest, setWeeklyDigest] = useState(user?.preferences?.weeklyDigest ?? true);
  const [budgetAlerts, setBudgetAlerts] = useState(user?.preferences?.budgetAlerts ?? true);
  const [pushPreferences, setPushPreferences] = useState({
    pushPlannerReminders: user?.preferences?.pushPlannerReminders ?? true,
    pushSavingsGoals: user?.preferences?.pushSavingsGoals ?? true,
    pushBudgetAlerts: user?.preferences?.pushBudgetAlerts ?? true,
    pushTransactions: user?.preferences?.pushTransactions ?? true,
  });
  const [prefLoading, setPrefLoading] = useState(false);

  // Web Push Device State
  const [pushOverview, setPushOverview] = useState({
    supported: true,
    unsupportedReason: '',
    permission: 'default',
    browserSubscribed: false,
    serverConfigured: false,
    serverSubscribed: false,
    deviceCount: 0,
    statusError: '',
  });
  const [pushStatusLoading, setPushStatusLoading] = useState(false);
  const [pushActionBusy, setPushActionBusy] = useState(false);

  // Security / Password State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordLoading, setPasswordLoading] = useState(false);

  // Account Deletion State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  // Support / Feedback State
  const [fbSubject, setFbSubject] = useState('');
  const [fbType, setFbType] = useState('Feedback');
  const [fbMessage, setFbMessage] = useState('');
  const [fbLoading, setFbLoading] = useState(false);
  const [myFeedback, setMyFeedback] = useState([]);

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setEmail(user.email || '');
      setPhone(user.phone || '');
      setAvatar(user.avatar || '');
      setCurrency(user.currency || 'INR');
      if (user.preferences) {
        setEmailNotifications(user.preferences.emailNotifications ?? true);
        setWeeklyDigest(user.preferences.weeklyDigest ?? true);
        setBudgetAlerts(user.preferences.budgetAlerts ?? true);
        setPushPreferences({
          pushPlannerReminders: user.preferences.pushPlannerReminders ?? true,
          pushSavingsGoals: user.preferences.pushSavingsGoals ?? true,
          pushBudgetAlerts: user.preferences.pushBudgetAlerts ?? true,
          pushTransactions: user.preferences.pushTransactions ?? true,
        });
      }
    }
  }, [user]);

  const loadPushOverview = useCallback(async () => {
    setPushStatusLoading(true);
    try {
      const overview = await getPushOverview(notificationsAPI);
      setPushOverview(overview);
    } finally {
      setPushStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'preferences') {
      loadPushOverview();
    }
  }, [activeTab, loadPushOverview]);

  const fetchMyFeedback = useCallback(async () => {
    try {
      const res = await feedbackAPI.getMine();
      setMyFeedback(res.data?.data || []);
    } catch {
      // ignore initial load error
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'support') {
      fetchMyFeedback();
    }
  }, [activeTab, fetchMyFeedback]);

  const getInitials = (fullName) => {
    if (!fullName) return 'U';
    const parts = fullName.trim().split(' ');
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Active Member';
    try {
      return new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return 'Active Member';
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Full name is required.');
      return;
    }
    if (!email.trim()) {
      toast.error('Email address is required.');
      return;
    }

    setProfileLoading(true);
    try {
      const res = await settingsAPI.updateProfile({
        name,
        email,
        phone,
        avatar,
        currency,
      });

      if (res.data?.user) {
        updateUserProfile(res.data.user);
      } else {
        updateUserProfile({ name, email, phone, avatar, currency });
      }

      toast.success(res.data?.message || 'Profile updated successfully!');
      await refreshUser();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update profile information.');
    } finally {
      setProfileLoading(false);
    }
  };

  const handlePreferencesSubmit = async (e) => {
    e.preventDefault();
    setPrefLoading(true);
    try {
      const payload = {
        currency,
        preferences: {
          emailNotifications,
          weeklyDigest,
          budgetAlerts,
          ...pushPreferences,
        },
      };

      const res = await settingsAPI.updatePreferences(payload);
      if (res.data?.user) {
        updateUserProfile(res.data.user);
      }
      toast.success(res.data?.message || 'Preferences saved successfully!');
      await refreshUser();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update preferences.');
    } finally {
      setPrefLoading(false);
    }
  };

  const handleTogglePushCategory = (key, checked) => {
    setPushPreferences((prev) => ({
      ...prev,
      [key]: checked,
    }));
  };

  const handleEnablePhonePush = async () => {
    setPushActionBusy(true);
    try {
      const result = await enablePushNotifications(notificationsAPI);
      if (!result.success) {
        toast.error(result.message || 'Could not enable phone notifications.');
      } else {
        toast.success('Phone push notifications enabled for this device.');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to enable push notifications.');
    } finally {
      setPushActionBusy(false);
      await loadPushOverview();
    }
  };

  const handleDisablePhonePush = async () => {
    setPushActionBusy(true);
    try {
      const result = await disablePushNotifications(notificationsAPI);
      if (result.unsubscribed) {
        toast.success('Phone push notifications disabled for this device.');
      } else {
        toast.info('This device is not currently subscribed.');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to disable push notifications.');
    } finally {
      setPushActionBusy(false);
      await loadPushOverview();
    }
  };

  const handleSendTestPush = async () => {
    setPushActionBusy(true);
    try {
      const res = await sendTestPushNotification(notificationsAPI);
      const sentCount = res?.data?.delivery?.sent ?? 0;
      if (sentCount > 0) {
        toast.success(`Test push request dispatched to ${sentCount} device(s).`);
      } else {
        toast.info(res?.data?.message || 'Test notification request processed.');
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to send test push notification.');
    } finally {
      setPushActionBusy(false);
      await loadPushOverview();
    }
  };

  const hasLocalPassword = user?.hasPassword !== false;

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if ((hasLocalPassword && !currentPassword) || !newPassword) {
      toast.error('Please fill in the required password fields.');
      return;
    }
    if (newPassword.length < 6) {
      toast.error('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }

    setPasswordLoading(true);
    try {
      const payload = hasLocalPassword
        ? { currentPassword, newPassword, confirmPassword }
        : { newPassword, confirmPassword };
      const res = await settingsAPI.changePassword(payload);
      if (res.data?.user) {
        updateUserProfile(res.data.user);
      }
      toast.success(res.data?.message || 'Password updated successfully!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update password.');
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (hasLocalPassword && !deletePassword) {
      toast.error('Please enter your password to confirm account deletion.');
      return;
    }
    if (!hasLocalPassword && deleteConfirmEmail.trim().toLowerCase() !== (user?.email || '').toLowerCase()) {
      toast.error('Please enter your exact account email to confirm deletion.');
      return;
    }

    setDeletingAccount(true);
    try {
      const payload = hasLocalPassword
        ? { password: deletePassword }
        : { confirmEmail: deleteConfirmEmail.trim() };
      const res = await settingsAPI.deleteAccount(payload);
      toast.success(res.data?.message || 'Account deleted.');
      setDeleteModalOpen(false);
      logout();
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete account.');
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    if (!fbSubject.trim() || !fbMessage.trim()) {
      toast.error('Please enter a subject and message.');
      return;
    }

    setFbLoading(true);
    try {
      const res = await feedbackAPI.create({
        subject: fbSubject.trim(),
        type: fbType,
        message: fbMessage.trim(),
      });
      toast.success(res.data?.message || 'Feedback submitted.');
      setFbSubject('');
      setFbMessage('');
      fetchMyFeedback();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit feedback.');
    } finally {
      setFbLoading(false);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-info">
          <h2>Account Settings</h2>
          <p>Manage your personal profile, security, preferences, and support inquiries.</p>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="settings-tabs-nav">
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === 'profile' ? 'active' : ''}`}
          onClick={() => setActiveTab('profile')}
        >
          <User size={15} />
          <span>My Profile</span>
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === 'preferences' ? 'active' : ''}`}
          onClick={() => setActiveTab('preferences')}
        >
          <Sliders size={15} />
          <span>Preferences</span>
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === 'security' ? 'active' : ''}`}
          onClick={() => setActiveTab('security')}
        >
          <Lock size={15} />
          <span>Security</span>
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === 'support' ? 'active' : ''}`}
          onClick={() => setActiveTab('support')}
        >
          <MessageSquare size={15} />
          <span>Support</span>
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === 'info' ? 'active' : ''}`}
          onClick={() => setActiveTab('info')}
        >
          <Info size={15} />
          <span>Account Information</span>
        </button>
      </div>

      {/* TAB 1: MY PROFILE */}
      {activeTab === 'profile' && (
        <div className="settings-panel">
          <div className="settings-panel-header">
            <h3>Personal Profile</h3>
            <p>Update your personal information, avatar, and contact details.</p>
          </div>

          <div className="profile-avatar-row">
            <div className="profile-avatar-circle">
              {avatar ? (
                <img src={avatar} alt={name || 'User'} />
              ) : (
                <span>{getInitials(name || user?.name)}</span>
              )}
            </div>
            <div>
              <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--primary-dark)' }}>
                {name || 'User'}
              </div>
              <div style={{ fontSize: '12px', color: 'var(--secondary-text)', marginTop: '2px' }}>
                {email || ''} • {user?.role === 'admin' ? 'Administrator' : 'Standard User'}
              </div>
              <div style={{ fontSize: '11px', color: '#64748B', marginTop: '4px' }}>
                Member since {formatDate(user?.createdAt)}
              </div>
            </div>
          </div>

          <form onSubmit={handleProfileSubmit}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '18px' }}>
              <div className="form-group">
                <label>Full Name</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    className="form-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name"
                    required
                    style={{ paddingLeft: '32px' }}
                  />
                  <User size={14} color="#94A3B8" style={{ position: 'absolute', left: '10px', top: '12px' }} />
                </div>
              </div>

              <div className="form-group">
                <label>Email Address</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="email"
                    className="form-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    required
                    style={{ paddingLeft: '32px' }}
                  />
                  <Mail size={14} color="#94A3B8" style={{ position: 'absolute', left: '10px', top: '12px' }} />
                </div>
              </div>

              <div className="form-group">
                <label>Phone Number (Optional)</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="tel"
                    className="form-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    style={{ paddingLeft: '32px' }}
                  />
                  <Phone size={14} color="#94A3B8" style={{ position: 'absolute', left: '10px', top: '12px' }} />
                </div>
              </div>

              <div className="form-group">
                <label>Default Display Currency</label>
                <div style={{ position: 'relative' }}>
                  <select
                    className="form-select"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    style={{ paddingLeft: '32px' }}
                  >
                    <option value="INR">INR (₹) - Indian Rupee</option>
                    <option value="USD">USD ($) - US Dollar</option>
                    <option value="EUR">EUR (€) - Euro</option>
                    <option value="GBP">GBP (£) - British Pound</option>
                  </select>
                  <DollarSign size={14} color="#94A3B8" style={{ position: 'absolute', left: '10px', top: '12px' }} />
                </div>
              </div>

              <div className="form-group" style={{ gridColumn: '1 / -1' }}>
                <label>Avatar Image URL (Optional)</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="url"
                    className="form-input"
                    value={avatar}
                    onChange={(e) => setAvatar(e.target.value)}
                    placeholder="https://example.com/avatar.jpg"
                    style={{ paddingLeft: '32px' }}
                  />
                  <ImageIcon size={14} color="#94A3B8" style={{ position: 'absolute', left: '10px', top: '12px' }} />
                </div>
              </div>
            </div>

            <div style={{ marginTop: '24px', display: 'flex', justifyContent: 'flex-start' }}>
              <button type="submit" className="btn-primary" disabled={profileLoading} style={{ padding: '10px 22px' }}>
                <Save size={15} />
                <span>{profileLoading ? 'Saving Changes...' : 'Save Profile Changes'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: PREFERENCES */}
      {activeTab === 'preferences' && (
        <div className="settings-panel">
          <div className="settings-panel-header">
            <h3>Application Preferences</h3>
            <p>Customize notifications, alerts, and localized currency formatting across your workspace.</p>
          </div>

          <form onSubmit={handlePreferencesSubmit}>
            <div className="form-group" style={{ maxWidth: '360px', marginBottom: '24px' }}>
              <label>Default Currency</label>
              <select
                className="form-select"
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
              >
                <option value="INR">INR (₹) - Indian Rupee</option>
                <option value="USD">USD ($) - US Dollar</option>
                <option value="EUR">EUR (€) - Euro</option>
                <option value="GBP">GBP (£) - British Pound</option>
              </select>
            </div>

            <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '16px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--primary-dark)', marginBottom: '14px' }}>
                Notification Settings
              </h4>

              <div className="toggle-item">
                <div className="toggle-info">
                  <h4>Email Notifications</h4>
                  <p>Receive transaction confirmations and account notices via email.</p>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={emailNotifications}
                    onChange={(e) => setEmailNotifications(e.target.checked)}
                  />
                  <span className="slider"></span>
                </label>
              </div>

              <div className="toggle-item">
                <div className="toggle-info">
                  <h4>Weekly Financial Digest</h4>
                  <p>Get a weekly summary of your habit consistency, spending, and savings.</p>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={weeklyDigest}
                    onChange={(e) => setWeeklyDigest(e.target.checked)}
                  />
                  <span className="slider"></span>
                </label>
              </div>

              <div className="toggle-item">
                <div className="toggle-info">
                  <h4>Budget & Savings Alerts</h4>
                  <p>Display alerts on your dashboard when monthly budgets reach 80% or more.</p>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={budgetAlerts}
                    onChange={(e) => setBudgetAlerts(e.target.checked)}
                  />
                  <span className="slider"></span>
                </label>
              </div>

              {/* PHONE PUSH NOTIFICATIONS */}
              <div className="push-settings-box">
                <div className="push-settings-header">
                  <div>
                    <div className="push-settings-title">
                      <Smartphone size={16} color="#10B981" />
                      <span>Phone Push Notifications</span>
                    </div>
                    <p style={{ fontSize: '12px', color: '#64748B', marginTop: '4px' }}>
                      Register this browser or installed Android PWA to receive alerts on your device.
                    </p>
                  </div>
                </div>

                <div className="push-status-grid">
                  <div className="push-status-pill">
                    <div className="push-status-label">Permission Status</div>
                    <div
                      className={`push-status-value ${
                        pushOverview.permission === 'granted'
                          ? 'is-active'
                          : pushOverview.permission === 'denied'
                            ? 'is-blocked'
                            : ''
                      }`}
                    >
                      {PUSH_PERMISSION_LABELS[pushOverview.permission] || 'Unknown'}
                    </div>
                  </div>

                  <div className="push-status-pill">
                    <div className="push-status-label">This Device Subscription</div>
                    <div
                      className={`push-status-value ${
                        pushOverview.browserSubscribed ? 'is-active' : ''
                      }`}
                    >
                      {pushStatusLoading
                        ? 'Checking...'
                        : pushOverview.browserSubscribed
                          ? 'Active'
                          : 'Not Subscribed'}
                    </div>
                  </div>

                  <div className="push-status-pill">
                    <div className="push-status-label">Registered Devices</div>
                    <div className="push-status-value">
                      {pushStatusLoading ? '...' : pushOverview.deviceCount}
                    </div>
                  </div>
                </div>

                <div className="push-actions-row">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleEnablePhonePush}
                    disabled={
                      pushActionBusy ||
                      !pushOverview.supported ||
                      pushOverview.permission === 'denied'
                    }
                  >
                    <Bell size={15} />
                    <span>
                      {pushActionBusy
                        ? 'Processing...'
                        : pushOverview.browserSubscribed
                          ? 'Sync Phone Notifications'
                          : 'Enable Phone Notifications'}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={handleSendTestPush}
                    disabled={
                      pushActionBusy ||
                      !pushOverview.serverConfigured ||
                      (!pushOverview.browserSubscribed && !pushOverview.serverSubscribed)
                    }
                  >
                    <Send size={14} />
                    <span>Send Test Notification</span>
                  </button>

                  <button
                    type="button"
                    className="btn-danger"
                    onClick={handleDisablePhonePush}
                    disabled={pushActionBusy || !pushOverview.browserSubscribed}
                  >
                    <BellOff size={14} />
                    <span>Disable Phone Notifications</span>
                  </button>
                </div>

                {!pushOverview.supported && (
                  <div className="push-notice is-warning">{pushOverview.unsupportedReason}</div>
                )}

                {pushOverview.supported && pushOverview.permission === 'denied' && (
                  <div className="push-notice is-warning">
                    Notification permission is blocked for NestWealth. Open your browser site settings to allow notifications, then tap Enable Phone Notifications again.
                  </div>
                )}

                {pushOverview.supported &&
                  pushOverview.permission !== 'denied' &&
                  !pushOverview.serverConfigured &&
                  !pushStatusLoading && (
                    <div className="push-notice">
                      {pushOverview.statusError ||
                        'Push delivery is awaiting server VAPID configuration.'}
                    </div>
                  )}

                <div className="push-category-group">
                  {PUSH_CATEGORY_OPTIONS.map((item) => (
                    <div className="toggle-item" key={item.key}>
                      <div className="toggle-info">
                        <h4>{item.title}</h4>
                        <p>{item.description}</p>
                      </div>
                      <label className="switch">
                        <input
                          type="checkbox"
                          checked={Boolean(pushPreferences[item.key])}
                          onChange={(e) => handleTogglePushCategory(item.key, e.target.checked)}
                        />
                        <span className="slider"></span>
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div style={{ marginTop: '28px', display: 'flex', justifyContent: 'flex-start' }}>
              <button type="submit" className="btn-primary" disabled={prefLoading} style={{ padding: '10px 22px' }}>
                <Save size={15} />
                <span>{prefLoading ? 'Saving Preferences...' : 'Save Preferences'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: SECURITY (PASSWORD CHANGE & ACCOUNT DELETION) */}
      {activeTab === 'security' && (
        <div className="settings-panel">
          <div className="settings-panel-header">
            <h3>Password & Security</h3>
            <p>Update your account password or manage account removal.</p>
          </div>

          <form onSubmit={handlePasswordSubmit} style={{ maxWidth: '460px' }}>
            {hasLocalPassword ? (
              <div className="form-group">
                <label>Current Password</label>
                <input
                  type="password"
                  className="form-input"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter current password"
                  required
                  autoComplete="current-password"
                />
              </div>
            ) : (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '8px',
                  backgroundColor: '#EFF6FF',
                  border: '1px solid #BFDBFE',
                  color: '#1E40AF',
                  fontSize: '12px',
                  marginBottom: '14px',
                }}
              >
                You signed in with Google. Set a password below if you also want to sign in with email and password.
              </div>
            )}

            <div className="form-group">
              <label>New Password</label>
              <input
                type="password"
                className="form-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 6 characters"
                minLength={6}
                required
                autoComplete="new-password"
              />
            </div>

            <div className="form-group">
              <label>Confirm New Password</label>
              <input
                type="password"
                className="form-input"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                minLength={6}
                required
                autoComplete="new-password"
              />
            </div>

            <button type="submit" className="btn-primary" disabled={passwordLoading} style={{ marginTop: '8px' }}>
              <Lock size={15} />
              <span>{passwordLoading ? 'Updating Password...' : 'Change Password'}</span>
            </button>
          </form>

          <div
            style={{
              marginTop: '32px',
              padding: '18px',
              borderRadius: '10px',
              border: '1px solid #FCA5A5',
              backgroundColor: '#FEF2F2',
            }}
          >
            <h4 style={{ fontSize: '14px', fontWeight: 700, color: '#991B1B', marginBottom: '6px' }}>
              Danger Zone — Delete Account
            </h4>
            <p style={{ fontSize: '12px', color: '#7F1D1D', marginBottom: '12px' }}>
              Permanently remove your account and all transactions, habits, budgets, and savings goals. This cannot be undone.
            </p>
            <button
              type="button"
              className="btn-danger"
              onClick={() => {
                setDeletePassword('');
                setDeleteConfirmEmail('');
                setDeleteModalOpen(true);
              }}
            >
              <Trash2 size={14} />
              <span>Delete My Account</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: SUPPORT / FEEDBACK */}
      {activeTab === 'support' && (
        <div className="settings-panel">
          <div className="settings-panel-header">
            <h3>Feedback & Support</h3>
            <p>Send feedback, bug reports, or feature requests directly to the admin team.</p>
          </div>

          <form onSubmit={handleFeedbackSubmit} style={{ maxWidth: '560px', marginBottom: '28px' }}>
            <div className="responsive-feedback-grid">
              <div className="form-group">
                <label>Subject</label>
                <input
                  type="text"
                  className="form-input"
                  value={fbSubject}
                  onChange={(e) => setFbSubject(e.target.value)}
                  placeholder="Brief summary of your feedback"
                  required
                />
              </div>
              <div className="form-group">
                <label>Category</label>
                <select className="form-select" value={fbType} onChange={(e) => setFbType(e.target.value)}>
                  <option value="Feedback">Feedback</option>
                  <option value="Bug Report">Bug Report</option>
                  <option value="Feature Request">Feature Request</option>
                  <option value="Support">Support</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>Message</label>
              <textarea
                className="form-textarea"
                rows={3}
                value={fbMessage}
                onChange={(e) => setFbMessage(e.target.value)}
                placeholder="Share details..."
                required
              />
            </div>

            <button type="submit" className="btn-primary" disabled={fbLoading}>
              <Send size={14} />
              <span>{fbLoading ? 'Submitting...' : 'Submit Feedback'}</span>
            </button>
          </form>

          {myFeedback.length > 0 && (
            <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: '18px' }}>
              <h4 style={{ fontSize: '14px', fontWeight: 700, marginBottom: '12px' }}>Your Submitted Tickets</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {myFeedback.map((fb) => (
                  <div
                    key={fb._id}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      backgroundColor: '#F8FAFC',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '13px', color: '#172B4D' }}>{fb.subject}</div>
                      <div style={{ fontSize: '12px', color: '#64748B' }}>{fb.message}</div>
                    </div>
                    <span className={`badge-role ${fb.status === 'Resolved' ? 'badge-status-active' : 'user'}`}>
                      {fb.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ACCOUNT INFORMATION */}
      {activeTab === 'info' && (
        <div className="settings-panel">
          <div className="settings-panel-header">
            <h3>Account Information</h3>
            <p>System details, role authorization status, and registration record.</p>
          </div>

          <div className="account-info-grid">
            <div className="account-info-card">
              <div className="label">Full Name</div>
              <div className="val">{user?.name || 'User'}</div>
            </div>

            <div className="account-info-card">
              <div className="label">Registered Email</div>
              <div className="val">{user?.email || ''}</div>
            </div>

            <div className="account-info-card">
              <div className="label">Account Role</div>
              <div style={{ marginTop: '4px' }}>
                <span className={`badge-role ${user?.role === 'admin' ? 'admin' : 'user'}`}>
                  {user?.role === 'admin' ? 'Administrator' : 'Standard User'}
                </span>
              </div>
            </div>

            <div className="account-info-card">
              <div className="label">Account Status</div>
              <div style={{ marginTop: '4px' }}>
                <span className={`badge-role ${user?.status === 'Inactive' ? 'admin' : 'badge-status-active'}`}>
                  <CheckCircle2 size={12} /> {user?.status || 'Active'}
                </span>
              </div>
            </div>

            <div className="account-info-card">
              <div className="label">Registration Date</div>
              <div className="val">{formatDate(user?.createdAt)}</div>
            </div>

            <div className="account-info-card">
              <div className="label">Display Currency</div>
              <div className="val">{user?.currency || 'INR'}</div>
            </div>

            <div className="account-info-card">
              <div className="label">Sign-In Method</div>
              <div className="val">
                {user?.authProvider === 'google' ? 'Google OAuth' : 'Email & Password'}
              </div>
            </div>
          </div>

          <div
            style={{
              padding: '14px 18px',
              backgroundColor: '#F1F5F9',
              borderRadius: 'var(--radius-md)',
              border: '1px solid #E2E8F0',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '12px',
              fontSize: '12.5px',
              color: '#475569',
              lineHeight: '1.5',
            }}
          >
            <AlertCircle size={18} color="#0284C7" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Security Policy Note:</strong> Account roles and core permissions are governed by backend security policies. Standard users cannot elevate their role to Administrator.
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        isOpen={deleteModalOpen}
        onClose={() => setDeleteModalOpen(false)}
        onConfirm={handleDeleteAccount}
        title="Confirm Account Deletion"
        message={
          <div>
            <p style={{ marginBottom: '12px' }}>
              {hasLocalPassword
                ? 'Enter your current password to permanently delete your NestWealth account.'
                : `Type your email (${user?.email || ''}) to permanently delete your NestWealth account.`}
            </p>
            {hasLocalPassword ? (
              <input
                type="password"
                className="form-input"
                placeholder="Enter password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            ) : (
              <input
                type="email"
                className="form-input"
                placeholder={user?.email || 'Enter your email'}
                value={deleteConfirmEmail}
                onChange={(e) => setDeleteConfirmEmail(e.target.value)}
              />
            )}
          </div>
        }
        confirmText="Delete Account"
        type="danger"
        loading={deletingAccount}
      />
    </div>
  );
};

export default Settings;
