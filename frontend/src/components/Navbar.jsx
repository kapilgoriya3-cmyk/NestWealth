import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Calendar,
  Bell,
  Check,
  CheckCheck,
  Trash2,
  User,
  Settings,
  Info,
  ShieldCheck,
  LogOut,
  ChevronDown,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationContext';
import { useToast } from './Common/Toast';
import ConfirmModal from './Common/ConfirmModal';
import {
  getCategoryMeta,
  resolveNotificationTarget,
  formatRelativeTimestamp,
} from '../utils/notificationHelpers';

const Navbar = () => {
  const { user, isAdmin, logout } = useAuth();
  const {
    unreadCount,
    recentNotifications,
    loadingRecent,
    recentError,
    refreshRecent,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();
  const toast = useToast();
  const navigate = useNavigate();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [busyNotifId, setBusyNotifId] = useState(null);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const dropdownRef = useRef(null);
  const notifRef = useRef(null);

  // Date formatting e.g. "Thu, 29 Oct 2026"
  const today = new Date();
  const dateFormatted = today.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const fullName = user?.name || 'Account';
  const firstName = fullName.split(' ')[0];

  const hour = today.getHours();
  const timeGreeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // Generate 1-2 letter initials
  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].substring(0, 2).toUpperCase();
  };

  const initials = getInitials(fullName);

  // Close popovers on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
    };

    if (dropdownOpen || notifOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [dropdownOpen, notifOpen]);

  const handleToggleNotif = () => {
    setDropdownOpen(false);
    setNotifOpen((prev) => {
      const next = !prev;
      if (next) {
        refreshRecent();
      }
      return next;
    });
  };

  const handleNavigate = (path) => {
    setDropdownOpen(false);
    setNotifOpen(false);
    navigate(path);
  };

  const handleNotificationClick = async (item) => {
    const target = resolveNotificationTarget(item);
    setNotifOpen(false);
    if (!item.read) {
      try {
        await markAsRead(item._id);
      } catch {
        // Still allow navigation
      }
    }
    navigate(target);
  };

  const handlePopoverMarkRead = async (e, id) => {
    e.stopPropagation();
    try {
      setBusyNotifId(id);
      await markAsRead(id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to mark as read.');
    } finally {
      setBusyNotifId(null);
    }
  };

  const handlePopoverDelete = async (e, id) => {
    e.stopPropagation();
    try {
      setBusyNotifId(id);
      await deleteNotification(id);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete notification.');
    } finally {
      setBusyNotifId(null);
    }
  };

  const handlePopoverMarkAll = async () => {
    if (unreadCount === 0) return;
    try {
      setMarkingAll(true);
      await markAllAsRead();
      toast.success('All notifications marked as read.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to mark notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleLogoutConfirm = () => {
    setLogoutModalOpen(false);
    setDropdownOpen(false);
    logout();
    navigate('/login', { replace: true });
  };

  const unreadBadgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <>
      <header className="topbar">
        <div className="greeting">
          <h1>{timeGreeting}, {firstName} 👋</h1>
          <p>Small steps today, big wealth tomorrow.</p>
        </div>

        <div className="top-actions">
          <div className="date-pill">
            <Calendar size={14} color="#10B981" />
            <span>{dateFormatted}</span>
          </div>

          {/* Notification Bell & Popover */}
          <div className="notif-bell-wrapper" ref={notifRef}>
            <button
              type="button"
              className={`notif-bell-btn ${notifOpen ? 'active' : ''}`}
              onClick={handleToggleNotif}
              aria-label={
                unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
              }
              aria-haspopup="true"
              aria-expanded={notifOpen}
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="notif-badge" aria-hidden="true">
                  {unreadBadgeText}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="notif-popover" role="dialog" aria-label="Notifications">
                <div className="notif-popover-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span>Notifications</span>
                    {unreadCount > 0 && (
                      <span className="notif-unread-pill has-unread">{unreadCount}</span>
                    )}
                  </div>

                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="notif-popover-markall"
                      onClick={handlePopoverMarkAll}
                      disabled={markingAll}
                    >
                      <CheckCheck size={13} />
                      <span>{markingAll ? 'Updating...' : 'Mark all read'}</span>
                    </button>
                  )}
                </div>

                {loadingRecent && recentNotifications.length === 0 ? (
                  <div className="notif-popover-status">Loading notifications...</div>
                ) : recentError ? (
                  <div className="notif-popover-empty">
                    <AlertCircle size={22} color="#ED5B69" />
                    <p>Could not load notifications</p>
                    <span>{recentError}</span>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ marginTop: '8px', padding: '5px 12px', fontSize: '12px' }}
                      onClick={refreshRecent}
                    >
                      Retry
                    </button>
                  </div>
                ) : recentNotifications.length === 0 ? (
                  <div className="notif-popover-empty">
                    <Bell size={22} color="#10B981" />
                    <p>You&apos;re all caught up.</p>
                    <span>No notifications yet. Reminders and alerts will appear here.</span>
                  </div>
                ) : (
                  <div className="notif-popover-list">
                    {recentNotifications.map((item) => {
                      const meta = getCategoryMeta(item.type);
                      const IconComponent = meta.Icon;
                      const isBusy = busyNotifId === item._id;

                      return (
                        <div
                          key={item._id}
                          className={`notif-popover-item ${item.read ? 'read' : 'unread'}`}
                          onClick={() => handleNotificationClick(item)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleNotificationClick(item);
                            }
                          }}
                        >
                          <div
                            className="notif-cat-icon small"
                            style={{ backgroundColor: meta.bg, color: meta.color }}
                          >
                            <IconComponent size={15} />
                          </div>

                          <div className="notif-popover-item-body">
                            <div className="notif-popover-item-top">
                              <span className="notif-popover-item-title">{item.title}</span>
                              {!item.read && <span className="notif-unread-dot" />}
                            </div>
                            <p className="notif-popover-item-msg">{item.message}</p>
                            <div className="notif-popover-item-foot">
                              <span>{formatRelativeTimestamp(item.createdAt)}</span>
                              <div className="notif-popover-item-actions">
                                {!item.read && (
                                  <button
                                    type="button"
                                    className="notif-mini-btn"
                                    onClick={(e) => handlePopoverMarkRead(e, item._id)}
                                    disabled={isBusy}
                                    title="Mark as read"
                                    aria-label={`Mark "${item.title}" as read`}
                                  >
                                    <Check size={12} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="notif-mini-btn delete"
                                  onClick={(e) => handlePopoverDelete(e, item._id)}
                                  disabled={isBusy}
                                  title="Delete"
                                  aria-label={`Delete "${item.title}"`}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="notif-popover-footer">
                  <button
                    type="button"
                    className="notif-view-all-btn"
                    onClick={() => handleNavigate('/notifications')}
                  >
                    View all notifications
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Clickable Profile Pill with Dropdown */}
          <div className="user-profile-wrapper" ref={dropdownRef}>
            <div
              className={`user-profile-pill ${dropdownOpen ? 'active' : ''}`}
              onClick={() => {
                setNotifOpen(false);
                setDropdownOpen((prev) => !prev);
              }}
              role="button"
              tabIndex={0}
              aria-haspopup="true"
              aria-expanded={dropdownOpen}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setNotifOpen(false);
                  setDropdownOpen((prev) => !prev);
                }
              }}
            >
              <div className="avatar-badge">
                {user?.avatar ? (
                  <img src={user.avatar} alt={fullName} />
                ) : (
                  <span>{initials}</span>
                )}
              </div>
              <span className="user-profile-name">{fullName}</span>
              <ChevronDown
                size={14}
                style={{
                  color: '#94A3B8',
                  transition: 'transform 0.2s',
                  transform: dropdownOpen ? 'rotate(180deg)' : 'none',
                }}
              />
            </div>

            {/* Dropdown Menu */}
            {dropdownOpen && (
              <div className="profile-dropdown-menu">
                <div className="profile-dropdown-header">
                  <div className="avatar-badge" style={{ width: '38px', height: '38px', fontSize: '14px' }}>
                    {user?.avatar ? (
                      <img src={user.avatar} alt={fullName} />
                    ) : (
                      <span>{initials}</span>
                    )}
                  </div>
                  <div className="profile-dropdown-user-info">
                    <div className="profile-dropdown-name">{fullName}</div>
                    <div className="profile-dropdown-email">{user?.email || 'No email attached'}</div>
                    <span className={`profile-dropdown-role ${user?.role === 'admin' ? 'admin' : 'user'}`}>
                      {user?.role === 'admin' ? 'Administrator' : 'User'}
                    </span>
                  </div>
                </div>

                <div className="profile-dropdown-items">
                  <button
                    type="button"
                    className="profile-dropdown-item"
                    onClick={() => handleNavigate('/notifications')}
                  >
                    <Bell size={15} color="#10B981" />
                    <span>Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
                  </button>

                  <button
                    type="button"
                    className="profile-dropdown-item"
                    onClick={() => handleNavigate('/settings?tab=profile')}
                  >
                    <User size={15} color="#10B981" />
                    <span>My Profile</span>
                  </button>

                  <button
                    type="button"
                    className="profile-dropdown-item"
                    onClick={() => handleNavigate('/settings?tab=preferences')}
                  >
                    <Settings size={15} color="#4389E8" />
                    <span>Account Settings</span>
                  </button>

                  <button
                    type="button"
                    className="profile-dropdown-item"
                    onClick={() => handleNavigate('/settings?tab=info')}
                  >
                    <Info size={15} color="#F59E0B" />
                    <span>Account Information</span>
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      className="profile-dropdown-item"
                      onClick={() => handleNavigate('/admin')}
                    >
                      <ShieldCheck size={15} color="#D97706" />
                      <span>Admin Panel</span>
                    </button>
                  )}

                  <div className="profile-dropdown-divider" />

                  <button
                    type="button"
                    className="profile-dropdown-item danger"
                    onClick={() => {
                      setDropdownOpen(false);
                      setLogoutModalOpen(true);
                    }}
                  >
                    <LogOut size={15} />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Custom Logout Confirmation Modal */}
      <ConfirmModal
        isOpen={logoutModalOpen}
        onClose={() => setLogoutModalOpen(false)}
        onConfirm={handleLogoutConfirm}
        title="Sign Out"
        message="Are you sure you want to sign out of your NestWealth account?"
        confirmText="Yes, Sign Out"
        cancelText="Stay Signed In"
        type="danger"
      />
    </>
  );
};

export default Navbar;
