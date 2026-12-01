import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { notificationsAPI } from '../services/api';
import { useAuth } from './AuthContext';

const NotificationContext = createContext();

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};

export const NotificationProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentNotifications, setRecentNotifications] = useState([]);
  const [loadingRecent, setLoadingRecent] = useState(false);
  const [recentError, setRecentError] = useState('');
  const [mutationVersion, setMutationVersion] = useState(0);

  const refreshUnreadCount = useCallback(async () => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      return 0;
    }
    try {
      const res = await notificationsAPI.getUnreadCount();
      const count = Number(res.data?.unreadCount ?? 0);
      setUnreadCount(count);
      return count;
    } catch {
      return null;
    }
  }, [isAuthenticated]);

  const refreshRecent = useCallback(async () => {
    if (!isAuthenticated) {
      setRecentNotifications([]);
      setUnreadCount(0);
      return;
    }
    try {
      setLoadingRecent(true);
      setRecentError('');
      const res = await notificationsAPI.getAll({ page: 1, limit: 6 });
      setRecentNotifications(res.data?.data || []);
      if (typeof res.data?.unreadCount === 'number') {
        setUnreadCount(res.data.unreadCount);
      }
    } catch (err) {
      setRecentError(err.response?.data?.message || 'Unable to load notifications.');
    } finally {
      setLoadingRecent(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) {
      setUnreadCount(0);
      setRecentNotifications([]);
      setRecentError('');
      return;
    }

    refreshUnreadCount();

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        refreshUnreadCount();
      }
    }, 60000);

    const handleFocus = () => {
      refreshUnreadCount();
    };

    window.addEventListener('focus', handleFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [isAuthenticated, refreshUnreadCount]);

  const markAsRead = useCallback(async (id) => {
    const res = await notificationsAPI.markAsRead(id);
    const updated = res.data?.data;
    if (typeof res.data?.unreadCount === 'number') {
      setUnreadCount(res.data.unreadCount);
    }
    setRecentNotifications((prev) =>
      prev.map((item) =>
        item._id === id
          ? updated || { ...item, read: true, readAt: new Date().toISOString() }
          : item
      )
    );
    setMutationVersion((v) => v + 1);
    return res.data;
  }, []);

  const markAllAsRead = useCallback(async () => {
    const res = await notificationsAPI.markAllAsRead();
    if (typeof res.data?.unreadCount === 'number') {
      setUnreadCount(res.data.unreadCount);
    } else {
      setUnreadCount(0);
    }
    const nowIso = new Date().toISOString();
    setRecentNotifications((prev) =>
      prev.map((item) => (item.read ? item : { ...item, read: true, readAt: nowIso }))
    );
    setMutationVersion((v) => v + 1);
    return res.data;
  }, []);

  const deleteNotification = useCallback(async (id) => {
    const res = await notificationsAPI.delete(id);
    if (typeof res.data?.unreadCount === 'number') {
      setUnreadCount(res.data.unreadCount);
    }
    setRecentNotifications((prev) => prev.filter((item) => item._id !== id));
    setMutationVersion((v) => v + 1);
    return res.data;
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        unreadCount,
        setUnreadCount,
        recentNotifications,
        loadingRecent,
        recentError,
        mutationVersion,
        refreshUnreadCount,
        refreshRecent,
        markAsRead,
        markAllAsRead,
        deleteNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};
