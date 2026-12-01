const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Habit = require('../models/Habit');
const SavingsGoal = require('../models/SavingsGoal');
const Budget = require('../models/Budget');
const Feedback = require('../models/Feedback');
const PlannerTask = require('../models/PlannerTask');
const MonthlyGoal = require('../models/MonthlyGoal');
const WeeklyMilestone = require('../models/WeeklyMilestone');
const { sanitizeUser } = require('../utils/sanitizeUser');

const SUPPORTED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP'];

const isValidAvatarUrl = (value) => {
  if (value === '') return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return /^https?:\/\/.+/i.test(trimmed) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed);
};

// @desc    Update user personal profile details
// @route   PUT /api/settings/profile
// @access  Private
exports.updateProfile = async (req, res, next) => {
  try {
    const { name, email, phone, avatar, currency } = req.body;
    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (email && email.trim().toLowerCase() !== user.email) {
      const trimmedEmail = email.trim().toLowerCase();
      const emailExists = await User.findOne({ email: trimmedEmail });
      if (emailExists) {
        return res.status(400).json({
          success: false,
          message: 'An account with that email address is already registered.',
        });
      }
      user.email = trimmedEmail;
    }

    if (name) user.name = name.trim();
    if (phone !== undefined) user.phone = phone.trim();

    if (avatar !== undefined) {
      if (!isValidAvatarUrl(avatar)) {
        return res.status(400).json({
          success: false,
          message: 'Avatar must be an empty string or a valid http(s) / image URL.',
        });
      }
      user.avatar = avatar.trim();
    }

    if (currency) {
      if (!SUPPORTED_CURRENCIES.includes(currency)) {
        return res.status(400).json({
          success: false,
          message: `Unsupported currency. Choose one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
        });
      }
      user.currency = currency;
      if (user.preferences) user.preferences.currency = currency;
    }

    // STRICT: user.role and user.status can NEVER be modified by this endpoint
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user preferences (currency & notifications)
// @route   PUT /api/settings/preferences
// @access  Private
exports.updatePreferences = async (req, res, next) => {
  try {
    const currency = req.body.currency || req.body.preferences?.currency;
    const emailNotifications =
      req.body.preferences?.emailNotifications !== undefined
        ? req.body.preferences.emailNotifications
        : req.body.emailNotifications;
    const weeklyDigest =
      req.body.preferences?.weeklyDigest !== undefined
        ? req.body.preferences.weeklyDigest
        : req.body.weeklyDigest;
    const budgetAlerts =
      req.body.preferences?.budgetAlerts !== undefined
        ? req.body.preferences.budgetAlerts
        : req.body.budgetAlerts;

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (!user.preferences) {
      user.preferences = {};
    }

    if (currency) {
      if (!SUPPORTED_CURRENCIES.includes(currency)) {
        return res.status(400).json({
          success: false,
          message: `Unsupported currency. Choose one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
        });
      }
      user.currency = currency;
      user.preferences.currency = currency;
    }

    if (emailNotifications !== undefined) {
      user.preferences.emailNotifications = Boolean(emailNotifications);
    }

    if (weeklyDigest !== undefined) {
      user.preferences.weeklyDigest = Boolean(weeklyDigest);
    }

    if (budgetAlerts !== undefined) {
      user.preferences.budgetAlerts = Boolean(budgetAlerts);
    }

    await user.save();

    res.status(200).json({
      success: true,
      message: 'Preferences saved successfully.',
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Change or set user password
// @route   PUT /api/settings/password
// @access  Private
exports.changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;

    if (!newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a new password.',
      });
    }

    if (confirmPassword && newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'New password and confirmation password do not match.',
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 6 characters long.',
      });
    }

    const user = await User.findById(req.user.id).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (user.password) {
      if (!currentPassword) {
        return res.status(400).json({
          success: false,
          message: 'Please provide both your current password and new password.',
        });
      }

      const isMatch = await user.matchPassword(currentPassword);
      if (!isMatch) {
        return res.status(400).json({
          success: false,
          message: 'Current password does not match our records.',
        });
      }

      if (currentPassword === newPassword) {
        return res.status(400).json({
          success: false,
          message: 'New password must be different from your current password.',
        });
      }
    }

    user.password = newPassword;
    user.hasPassword = true;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password updated successfully. Please keep your password safe.',
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete current user account & all owned records
// @route   DELETE /api/settings/account
// @access  Private
exports.deleteAccount = async (req, res, next) => {
  try {
    const { password, confirmEmail } = req.body || {};

    const user = await User.findById(req.user.id).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (user.password) {
      if (!password) {
        return res.status(400).json({
          success: false,
          message: 'Please confirm your password to delete your account.',
        });
      }

      const isMatch = await user.matchPassword(password);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: 'Incorrect password. Account deletion cancelled.',
        });
      }
    } else {
      if (!confirmEmail || confirmEmail.trim().toLowerCase() !== user.email) {
        return res.status(400).json({
          success: false,
          message: 'Please enter your account email address to confirm deletion.',
        });
      }
    }

    await Promise.all([
      Transaction.deleteMany({ user: user._id }),
      Habit.deleteMany({ user: user._id }),
      SavingsGoal.deleteMany({ user: user._id }),
      Budget.deleteMany({ user: user._id }),
      Feedback.deleteMany({ user: user._id }),
      PlannerTask.deleteMany({ user: user._id }),
      MonthlyGoal.deleteMany({ user: user._id }),
      WeeklyMilestone.deleteMany({ user: user._id }),
    ]);

    await user.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Your account and all associated financial records have been deleted.',
    });
  } catch (error) {
    next(error);
  }
};
