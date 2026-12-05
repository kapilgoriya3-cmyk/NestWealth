const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const User = require('../models/User');
const { sendPushToUser } = require('./pushService');

const CATEGORY_PUSH_PREF_MAP = {
  planner: 'pushPlannerReminders',
  savings: 'pushSavingsGoals',
  budget: 'pushBudgetAlerts',
  transactions: 'pushTransactions',
};

const CURRENCY_SYMBOLS = {
  INR: '₹',
  USD: '$',
  EUR: '€',
  GBP: '£',
};

const formatNotificationCurrency = (amount, currency = 'INR') => {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '';
  const code = String(currency || 'INR').toUpperCase();
  const symbol = CURRENCY_SYMBOLS[code] || `${code} `;
  const locale = code === 'INR' ? 'en-IN' : 'en-US';
  const hasDecimals = Math.round(num * 100) % 100 !== 0;
  const formatted = num.toLocaleString(locale, {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
  return `${symbol}${formatted}`;
};

const truncateNotificationText = (value, maxLength) => {
  const str = String(value || '').trim();
  if (str.length <= maxLength) return str;
  return `${str.slice(0, maxLength - 1)}…`;
};

const canExecuteModelQuery = (Model, methodName) =>
  mongoose.connection.readyState === 1 || Model[methodName] !== mongoose.Model[methodName];

const loadUserForNotification = async (userId) => {
  if (!userId || !canExecuteModelQuery(User, 'findById')) {
    return null;
  }

  try {
    const query = User.findById(userId);
    if (query && typeof query.select === 'function') {
      return await query.select('status currency preferences');
    }
    return await query;
  } catch (err) {
    console.warn('Notification user lookup warning:', err.message);
    return null;
  }
};

/**
 * Create an in-app Notification first, then dispatch Web Push (if enabled)
 * without ever duplicating pushes on 11000 errors or crashing caller workflows.
 */
const dispatchUserNotification = async ({
  userId,
  title,
  message,
  type = 'system',
  actionUrl = '/notifications',
  scheduledFor = null,
  deliveryStatus = 'delivered',
  sourceType = null,
  sourceId = null,
  dedupeKey,
  tag,
  preferenceKey,
  preloadedUser = null,
}) => {
  const normalizedTitle = truncateNotificationText(title, 140);
  const normalizedMessage = truncateNotificationText(message, 500);
  const normalizedActionUrl =
    typeof actionUrl === 'string' && actionUrl.trim().startsWith('/') && !actionUrl.trim().startsWith('//')
      ? actionUrl.trim().slice(0, 300)
      : '/notifications';

  if (!userId || !normalizedTitle || !normalizedMessage) {
    return {
      created: false,
      deduplicated: false,
      pushSent: false,
      delivery: null,
    };
  }

  const notificationPayload = {
    userId,
    title: normalizedTitle,
    message: normalizedMessage,
    type,
    actionUrl: normalizedActionUrl,
    scheduledFor,
    deliveryStatus,
    sourceType,
    sourceId,
  };

  if (typeof dedupeKey === 'string' && dedupeKey.trim()) {
    notificationPayload.dedupeKey = dedupeKey.trim();
  }

  let notification;
  try {
    if (!canExecuteModelQuery(Notification, 'create')) {
      return {
        created: false,
        deduplicated: false,
        pushSent: false,
        delivery: null,
      };
    }
    notification = await Notification.create(notificationPayload);
  } catch (err) {
    if (err && err.code === 11000) {
      return {
        created: false,
        deduplicated: true,
        pushSent: false,
        delivery: null,
      };
    }

    console.error('Failed to persist in-app notification:', err.message);
    return {
      created: false,
      deduplicated: false,
      dbError: err,
      pushSent: false,
      delivery: null,
    };
  }

  const resolvedUser = preloadedUser || (await loadUserForNotification(userId));
  const resolvedPrefKey = preferenceKey || CATEGORY_PUSH_PREF_MAP[type];

  if (!resolvedUser || resolvedUser.status === 'Inactive') {
    return {
      created: true,
      deduplicated: false,
      notification,
      pushSent: false,
      pushSkippedReason: !resolvedUser ? 'user_unavailable' : 'inactive_account',
      delivery: null,
    };
  }

  if (resolvedPrefKey && resolvedUser.preferences?.[resolvedPrefKey] === false) {
    return {
      created: true,
      deduplicated: false,
      notification,
      pushSent: false,
      pushSkippedReason: 'preference_disabled',
      delivery: null,
    };
  }

  try {
    const delivery = await sendPushToUser(userId, {
      title: notification.title || title,
      body: notification.message || message,
      actionUrl: notification.actionUrl || actionUrl,
      tag: notificationPayload.dedupeKey || tag || `nestwealth-${type}`,
      type,
    });

    return {
      created: true,
      deduplicated: false,
      notification,
      pushSent: Boolean(delivery && delivery.sent > 0),
      delivery,
    };
  } catch (err) {
    console.warn('Web Push dispatch error:', err.message);
    return {
      created: true,
      deduplicated: false,
      notification,
      pushSent: false,
      pushError: err.message,
      delivery: null,
    };
  }
};

module.exports = {
  CATEGORY_PUSH_PREF_MAP,
  formatNotificationCurrency,
  loadUserForNotification,
  dispatchUserNotification,
};
