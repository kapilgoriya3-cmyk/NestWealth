const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const { NOTIFICATION_TYPES } = require('../models/Notification');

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
