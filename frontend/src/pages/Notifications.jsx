import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CheckCheck,
  Trash2,
  RefreshCw,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { notificationsAPI } from '../services/api';
import { useNotifications } from '../context/NotificationContext';
import { useToast } from '../components/Common/Toast';
import { LoadingSpinner, EmptyState } from '../components/Common/EmptyState';
import {
  NOTIFICATION_FILTERS,
  getCategoryMeta,
  resolveNotificationTarget,
  formatRelativeTimestamp,
  formatExactTimestamp,
} from '../utils/notificationHelpers';

const PAGE_LIMIT = 15;

const Notifications = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const {
    unreadCount,
    setUnreadCount,
    mutationVersion,
    markAsRead,
    markAllAsRead,
    deleteNotification,
  } = useNotifications();

  const [activeFilter, setActiveFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_LIMIT,
    total: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const fetchNotifications = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = { page, limit: PAGE_LIMIT };
      if (activeFilter !== 'all') {
        params.category = activeFilter;
      }
      const res = await notificationsAPI.getAll(params);
      setNotifications(res.data?.data || []);
      if (typeof res.data?.unreadCount === 'number') {
        setUnreadCount(res.data.unreadCount);
      }
      if (res.data?.pagination) {
        setPagination(res.data.pagination);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [activeFilter, page, setUnreadCount]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications, mutationVersion]);

  const handleFilterChange = (filterId) => {
    setActiveFilter(filterId);
    setPage(1);
  };

  const handleOpenNotification = async (item) => {
    const target = resolveNotificationTarget(item);
    if (!item.read) {
      try {
        await markAsRead(item._id);
      } catch {
        // Proceed with navigation even if read sync fails transiently
      }
    }
    navigate(target);
  };

  const handleMarkOneRead = async (e, id) => {
    e.stopPropagation();
    try {
      setBusyId(id);
      await markAsRead(id);
      toast.success('Notification marked as read.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update notification.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAll = async () => {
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

  const handleDelete = async (e, id) => {
    e.stopPropagation();
    try {
      setBusyId(id);
      await deleteNotification(id);
      toast.success('Notification deleted.');
      if (notifications.length === 1 && page > 1) {
        setPage((p) => p - 1);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete notification.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h2>Notification Centre</h2>
            <span className={`notif-unread-pill ${unreadCount > 0 ? 'has-unread' : ''}`}>
              {unreadCount} unread
            </span>
          </div>
          <p>Stay updated on your planner schedules, savings goals, budgets, and transactions.</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={fetchNotifications}
            disabled={loading}
            aria-label="Refresh notifications"
          >
            <RefreshCw size={14} className={loading ? 'spin-icon' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="btn-primary"
            onClick={handleMarkAll}
            disabled={markingAll || unreadCount === 0}
          >
            <CheckCheck size={15} />
            <span>{markingAll ? 'Updating...' : 'Mark all as read'}</span>
          </button>
        </div>
      </div>

      {/* Category Filters */}
      <div className="tabs-nav" role="tablist" aria-label="Notification category filters">
        {NOTIFICATION_FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={activeFilter === f.id}
            className={`tab-btn ${activeFilter === f.id ? 'active' : ''}`}
            onClick={() => handleFilterChange(f.id)}
          >
            {f.label}
            {f.id === 'unread' && unreadCount > 0 ? ` (${unreadCount})` : ''}
          </button>
        ))}
      </div>

      {/* Body */}
      {loading && notifications.length === 0 ? (
        <LoadingSpinner text="Loading notifications..." />
      ) : error ? (
        <div className="card-panel notif-error-state">
          <AlertCircle size={32} color="#ED5B69" />
          <h3>Could not load notifications</h3>
          <p>{error}</p>
          <button type="button" className="btn-primary" onClick={fetchNotifications}>
            Try Again
          </button>
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          message={
            activeFilter === 'unread'
              ? 'You have no unread notifications.'
              : activeFilter === 'all'
              ? 'No notifications yet. Alerts and reminders will appear here.'
              : `No ${activeFilter} notifications found.`
          }
          actionText={activeFilter !== 'all' ? 'View All Notifications' : undefined}
          onAction={activeFilter !== 'all' ? () => handleFilterChange('all') : undefined}
        />
      ) : (
        <div className="notif-list-stack">
          {notifications.map((item) => {
            const meta = getCategoryMeta(item.type);
            const IconComponent = meta.Icon;
            const isBusy = busyId === item._id;

            return (
              <div
                key={item._id}
                className={`card-panel notif-page-card ${item.read ? 'read' : 'unread'}`}
                onClick={() => handleOpenNotification(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenNotification(item);
                  }
                }}
              >
                <div
                  className="notif-cat-icon"
                  style={{ backgroundColor: meta.bg, color: meta.color }}
                >
                  <IconComponent size={18} />
                </div>

                <div className="notif-page-body">
                  <div className="notif-page-title-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      {!item.read && <span className="notif-unread-dot" aria-label="Unread" />}
                      <h4 className="notif-page-title">{item.title}</h4>
                      <span
                        className="planner-pill"
                        style={{ backgroundColor: meta.bg, color: meta.color }}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <span
                      className="notif-page-time"
                      title={formatExactTimestamp(item.createdAt)}
                    >
                      {formatRelativeTimestamp(item.createdAt)}
                    </span>
                  </div>

                  <p className="notif-page-message">{item.message}</p>

                  <div className="notif-page-meta-row">
                    <span className="notif-page-exact-time">
                      {formatExactTimestamp(item.createdAt)}
                    </span>

                    <div className="notif-page-actions">
                      <span className="notif-open-hint">
                        <ExternalLink size={12} />
                        <span>Open</span>
                      </span>

                      {!item.read && (
                        <button
                          type="button"
                          className="btn-ghost notif-inline-btn"
                          onClick={(e) => handleMarkOneRead(e, item._id)}
                          disabled={isBusy}
                          aria-label={`Mark "${item.title}" as read`}
                        >
                          <Check size={13} />
                          <span>Mark read</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="action-icon-btn delete"
                        onClick={(e) => handleDelete(e, item._id)}
                        disabled={isBusy}
                        title="Delete notification"
                        aria-label={`Delete "${item.title}"`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!error && pagination.totalPages > 1 && (
        <div className="pagination-controls" style={{ paddingTop: '20px' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 12px', fontSize: '12px' }}
            disabled={!pagination.hasPrevPage || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft size={14} />
            <span>Previous</span>
          </button>

          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>

          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 12px', fontSize: '12px' }}
            disabled={!pagination.hasNextPage || loading}
            onClick={() => setPage((p) => p + 1)}
          >
            <span>Next</span>
            <ChevronRight size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

export default Notifications;
