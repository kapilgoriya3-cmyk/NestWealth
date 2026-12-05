const crypto = require('crypto');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { NOTIFICATION_TYPES } = require('../models/Notification');
const PushSubscription = require('../models/PushSubscription');
const {
  isPushConfigured,
  getPublicVapidKey,
  sendPushToUser,
} = require('../services/pushService');
const { processDuePlannerReminders } = require('../services/plannerReminderWorker');

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 15;
const MAX_LIMIT = 50;

const parsePositiveInt = (val, fallback) => {
  const num = Number.parseInt(val, 10);
  return Number.isFinite(num) && num >= 1 ? num : fallback;
};

// @desc    Get paginated notifications for authenticated user
// @route   GET /api/notifications
// @access  Private
exports.getNotifications = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const page = parsePositiveInt(req.query.page, DEFAULT_PAGE);
    const limit = Math.min(MAX_LIMIT, parsePositiveInt(req.query.limit, DEFAULT_LIMIT));
    const skip = (page - 1) * limit;

    const filter = { userId };
    const rawFilter = String(req.query.category || req.query.type || '').trim().toLowerCase();

    if (rawFilter === 'unread' || String(req.query.read || '').toLowerCase() === 'false') {
      filter.read = false;
    } else if (String(req.query.read || '').toLowerCase() === 'true') {
      filter.read = true;
    } else if (rawFilter && rawFilter !== 'all') {
      if (!NOTIFICATION_TYPES.includes(rawFilter)) {
        return res.status(400).json({
          success: false,
          message: `Invalid notification filter "${rawFilter}".`,
        });
      }
      filter.type = rawFilter;
    }

    const [notifications, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Notification.countDocuments(filter),
      Notification.countDocuments({ userId, read: false }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / limit));

    res.status(200).json({
      success: true,
      data: notifications,
      unreadCount,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get unread notification count for authenticated user
// @route   GET /api/notifications/unread-count
// @access  Private
exports.getUnreadCount = async (req, res, next) => {
  try {
    const unreadCount = await Notification.countDocuments({
      userId: req.user.id,
      read: false,
    });

    res.status(200).json({
      success: true,
      unreadCount,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark a single notification as read (with ownership check)
// @route   PATCH /api/notifications/:id/read
// @access  Private
exports.markAsRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid notification ID.',
      });
    }

    const notification = await Notification.findById(id);
    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.',
      });
    }

    if (String(notification.userId) !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to access this notification.',
      });
    }

    if (!notification.read) {
      notification.read = true;
      notification.readAt = new Date();
      await notification.save();
    }

    const unreadCount = await Notification.countDocuments({
      userId,
      read: false,
    });

    res.status(200).json({
      success: true,
      data: notification,
      unreadCount,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Mark all notifications as read for authenticated user
// @route   PATCH /api/notifications/read-all
// @access  Private
exports.markAllAsRead = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const now = new Date();

    const result = await Notification.updateMany(
      { userId, read: false },
      { $set: { read: true, readAt: now } }
    );

    const unreadCount = await Notification.countDocuments({
      userId,
      read: false,
    });

    res.status(200).json({
      success: true,
      modifiedCount: result?.modifiedCount ?? 0,
      unreadCount,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a single notification (with ownership check)
// @route   DELETE /api/notifications/:id
// @access  Private
exports.deleteNotification = async (req, res, next) => {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid notification ID.',
      });
    }

    const notification = await Notification.findById(id);
    if (!notification) {
      return res.status(404).json({
        success: false,
        message: 'Notification not found.',
      });
    }

    if (String(notification.userId) !== String(userId)) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this notification.',
      });
    }

    await notification.deleteOne();

    const unreadCount = await Notification.countDocuments({
      userId,
      read: false,
    });

    res.status(200).json({
      success: true,
      message: 'Notification deleted.',
      unreadCount,
    });
  } catch (error) {
    next(error);
  }
};

const sanitizePushSubscription = (sub) => ({
  _id: sub._id,
  userAgent: sub.userAgent || '',
  isActive: Boolean(sub.isActive),
  lastSuccessAt: sub.lastSuccessAt || null,
  createdAt: sub.createdAt || null,
  updatedAt: sub.updatedAt || null,
});

const validatePushSubscriptionPayload = (body, headerUserAgent = '') => {
  const source =
    body && typeof body === 'object' && body.subscription && typeof body.subscription === 'object'
      ? body.subscription
      : body;

  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return { error: 'A valid push subscription object is required.' };
  }

  const rawEndpoint = typeof source.endpoint === 'string' ? source.endpoint.trim() : '';
  if (!rawEndpoint || rawEndpoint.length > 2000 || /\s/.test(rawEndpoint)) {
    return { error: 'A valid push subscription endpoint URL is required.' };
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawEndpoint);
  } catch {
    return { error: 'Push subscription endpoint must be a valid URL.' };
  }

  if (parsedUrl.protocol !== 'https:') {
    return { error: 'Push subscription endpoint must use HTTPS.' };
  }

  const keys = source.keys;
  if (!keys || typeof keys !== 'object' || Array.isArray(keys)) {
    return { error: 'Push subscription encryption keys are required.' };
  }

  const p256dh = typeof keys.p256dh === 'string' ? keys.p256dh.trim() : '';
  const auth = typeof keys.auth === 'string' ? keys.auth.trim() : '';

  if (!p256dh || p256dh.length < 16 || p256dh.length > 512 || /\s/.test(p256dh)) {
    return { error: 'Valid push subscription p256dh key is required.' };
  }

  if (!auth || auth.length < 8 || auth.length > 256 || /\s/.test(auth)) {
    return { error: 'Valid push subscription auth key is required.' };
  }

  const rawAgent =
    typeof body?.userAgent === 'string'
      ? body.userAgent
      : typeof source.userAgent === 'string'
        ? source.userAgent
        : headerUserAgent;

  return {
    endpoint: rawEndpoint,
    keys: { p256dh, auth },
    userAgent: String(rawAgent || '').trim().slice(0, 500),
  };
};

// @desc    Get public VAPID key for Web Push subscription
// @route   GET /api/notifications/push/vapid-public-key
// @access  Private
exports.getVapidPublicKey = async (req, res, next) => {
  try {
    const publicKey = getPublicVapidKey();
    if (!publicKey) {
      return res.status(503).json({
        success: false,
        configured: false,
        message: 'Web Push notifications are not configured on the server.',
      });
    }

    res.status(200).json({
      success: true,
      configured: true,
      publicKey,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Register or update a Web Push subscription for the authenticated user
// @route   POST /api/notifications/push/subscribe
// @access  Private
exports.subscribePush = async (req, res, next) => {
  try {
    const parsed = validatePushSubscriptionPayload(req.body, req.headers['user-agent']);
    if (parsed.error) {
      return res.status(400).json({
        success: false,
        message: parsed.error,
      });
    }

    const userId = req.user.id;
    const existing = await PushSubscription.findOne({ endpoint: parsed.endpoint });

    if (existing) {
      if (String(existing.userId) !== String(userId)) {
        return res.status(409).json({
          success: false,
          message: 'This push subscription endpoint is already registered.',
        });
      }

      existing.keys = parsed.keys;
      if (parsed.userAgent) {
        existing.userAgent = parsed.userAgent;
      }
      existing.isActive = true;
      existing.failureCount = 0;
      await existing.save();

      return res.status(200).json({
        success: true,
        message: 'Push subscription updated.',
        data: sanitizePushSubscription(existing),
      });
    }

    const created = await PushSubscription.create({
      userId,
      endpoint: parsed.endpoint,
      keys: parsed.keys,
      userAgent: parsed.userAgent,
      isActive: true,
      failureCount: 0,
    });

    res.status(201).json({
      success: true,
      message: 'Push subscription registered.',
      data: sanitizePushSubscription(created),
    });
  } catch (error) {
    if (error && error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'This push subscription endpoint is already registered.',
      });
    }
    next(error);
  }
};

// @desc    Unsubscribe the authenticated user's device from Web Push notifications
// @route   DELETE /api/notifications/push/unsubscribe
// @access  Private
exports.unsubscribePush = async (req, res, next) => {
  try {
    const rawEndpoint =
      typeof req.body?.endpoint === 'string'
        ? req.body.endpoint.trim()
        : typeof req.query?.endpoint === 'string'
          ? req.query.endpoint.trim()
          : '';

    if (!rawEndpoint) {
      return res.status(400).json({
        success: false,
        message: 'Subscription endpoint is required to unsubscribe.',
      });
    }

    const subscription = await PushSubscription.findOne({ endpoint: rawEndpoint });
    if (!subscription) {
      return res.status(404).json({
        success: false,
        message: 'Push subscription not found.',
      });
    }

    if (String(subscription.userId) !== String(req.user.id)) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to remove this push subscription.',
      });
    }

    await PushSubscription.deleteOne({ _id: subscription._id, userId: req.user.id });

    res.status(200).json({
      success: true,
      message: 'Device unsubscribed from push notifications.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get Web Push subscription status for the authenticated user
// @route   GET /api/notifications/push/status
// @access  Private
exports.getPushStatus = async (req, res, next) => {
  try {
    const configured = isPushConfigured();
    const subscriptions = await PushSubscription.find({
      userId: req.user.id,
      isActive: true,
    });

    const devices = [...(subscriptions || [])]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .map(sanitizePushSubscription);

    res.status(200).json({
      success: true,
      configured,
      subscribed: devices.length > 0,
      deviceCount: devices.length,
      devices,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Send a test Web Push notification to all active devices of the authenticated user
// @route   POST /api/notifications/push/test
// @access  Private
exports.sendTestPush = async (req, res, next) => {
  try {
    if (!isPushConfigured()) {
      return res.status(503).json({
        success: false,
        message: 'Web Push notifications are not configured on the server.',
      });
    }

    const { title, body, message, actionUrl } = req.body || {};

    let resolvedTitle = 'NestWealth Push Test';
    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim() || title.trim().length > 100) {
        return res.status(400).json({
          success: false,
          message: 'Test notification title must be a non-empty string up to 100 characters.',
        });
      }
      resolvedTitle = title.trim();
    }

    const rawBody = body !== undefined ? body : message;
    let resolvedBody = 'Web Push notifications are working on your device.';
    if (rawBody !== undefined) {
      if (typeof rawBody !== 'string' || !rawBody.trim() || rawBody.trim().length > 300) {
        return res.status(400).json({
          success: false,
          message: 'Test notification body must be a non-empty string up to 300 characters.',
        });
      }
      resolvedBody = rawBody.trim();
    }

    let resolvedActionUrl = '/notifications';
    if (actionUrl !== undefined) {
      if (
        typeof actionUrl !== 'string' ||
        !actionUrl.trim().startsWith('/') ||
        actionUrl.trim().startsWith('//') ||
        actionUrl.trim().length > 300
      ) {
        return res.status(400).json({
          success: false,
          message: 'actionUrl must be a valid relative application path.',
        });
      }
      resolvedActionUrl = actionUrl.trim();
    }

    const delivery = await sendPushToUser(req.user.id, {
      title: resolvedTitle,
      body: resolvedBody,
      actionUrl: resolvedActionUrl,
      tag: 'nestwealth-push-test',
      type: 'system',
    });

    if (delivery.totalDevices === 0) {
      return res.status(400).json({
        success: false,
        message: 'No active push subscriptions found for your account.',
      });
    }

    res.status(200).json({
      success: true,
      message: 'Test push notification sent.',
      delivery,
    });
  } catch (error) {
    next(error);
  }
};

const timingSafeSecretMatch = (expected, provided) => {
  if (!expected || !provided || typeof provided !== 'string') return false;
  const expectedDigest = crypto.createHash('sha256').update(expected).digest();
  const providedDigest = crypto.createHash('sha256').update(provided.trim()).digest();
  return crypto.timingSafeEqual(expectedDigest, providedDigest);
};

// @desc    Trigger scheduled planner reminder sweep (protected by CRON_SECRET)
// @route   POST /api/notifications/process-reminders
// @access  Scheduler / Cron Secret
exports.processScheduledReminders = async (req, res, next) => {
  try {
    const configuredSecret = process.env.CRON_SECRET ? process.env.CRON_SECRET.trim() : '';
    if (!configuredSecret) {
      return res.status(503).json({
        success: false,
        message: 'Scheduled reminder processing is not configured (missing CRON_SECRET).',
      });
    }

    const headerSecret = req.headers['x-cron-secret'];
    const authHeader = req.headers.authorization;
    const bearerSecret =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const providedSecret = typeof headerSecret === 'string' ? headerSecret : bearerSecret;

    if (!timingSafeSecretMatch(configuredSecret, providedSecret)) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized reminder scheduler request.',
      });
    }

    // If Mongoose is still establishing initial cold-start connection, wait briefly
    if (mongoose.connection.readyState === 2 && typeof mongoose.connection.asPromise === 'function') {
      await mongoose.connection.asPromise();
    }

    const summary = await processDuePlannerReminders();

    res.status(200).json({
      success: true,
      timestamp: new Date().toISOString(),
      summary,
    });
  } catch (error) {
    next(error);
  }
};
