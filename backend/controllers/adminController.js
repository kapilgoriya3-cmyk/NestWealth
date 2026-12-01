const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Habit = require('../models/Habit');
const SavingsGoal = require('../models/SavingsGoal');
const Budget = require('../models/Budget');
const Feedback = require('../models/Feedback');
const PlannerTask = require('../models/PlannerTask');
const MonthlyGoal = require('../models/MonthlyGoal');
const WeeklyMilestone = require('../models/WeeklyMilestone');
const { escapeRegex } = require('../utils/regex');

// @desc    Get all users with search, filter and pagination
// @route   GET /api/admin/users
// @access  Private/Admin
exports.getAdminUsers = async (req, res, next) => {
  try {
    const { search, status } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const query = {};

    if (search && search.trim()) {
      const regex = new RegExp(escapeRegex(search.trim()), 'i');
      query.$or = [{ name: regex }, { email: regex }];
    }

    if (status && ['Active', 'Inactive'].includes(status)) {
      query.status = status;
    }

    const totalUsers = await User.countDocuments(query);
    const totalPages = Math.max(1, Math.ceil(totalUsers / limit));
    const safePage = Math.min(page, totalPages);

    const users = await User.find(query)
      .select('-password')
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * limit)
      .limit(limit);

    res.status(200).json({
      success: true,
      totalUsers,
      currentPage: safePage,
      totalPages,
      users,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get admin high-level analytics & real platform stats
// @route   GET /api/admin/analytics
// @access  Private/Admin
exports.getAdminAnalytics = async (req, res, next) => {
  try {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    const [
      totalUsers,
      activeUsers,
      newUsersThisMonth,
      totalTransactions,
      txThisMonth,
      openFeedbackCount,
      txAggregation,
    ] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ status: 'Active' }),
      User.countDocuments({ createdAt: { $gte: startOfMonth } }),
      Transaction.countDocuments(),
      Transaction.countDocuments({ createdAt: { $gte: startOfMonth } }),
      Feedback.countDocuments({ status: 'Open' }),
      Transaction.aggregate([
        {
          $group: {
            _id: null,
            totalVolume: { $sum: '$amount' },
          },
        },
      ]),
    ]);

    const platformVolume = txAggregation.length > 0 ? txAggregation[0].totalVolume : 0;
    const activeRate = totalUsers > 0 ? Math.round((activeUsers / totalUsers) * 100) : 0;

    res.status(200).json({
      success: true,
      data: {
        totalUsers,
        activeUsers,
        inactiveUsers: Math.max(0, totalUsers - activeUsers),
        newUsersThisMonth,
        activeRate,
        totalTransactions,
        txThisMonth,
        openFeedbackCount,
        platformVolume,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user status (Active / Inactive)
// @route   PUT /api/admin/users/:id/status
// @access  Private/Admin
exports.updateUserStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['Active', 'Inactive'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }

    if (req.params.id === req.user.id && status === 'Inactive') {
      return res.status(400).json({
        success: false,
        message: 'Administrators cannot deactivate their own account.',
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    user.status = status;
    await user.save();

    res.status(200).json({
      success: true,
      message: `User status changed to ${status}.`,
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        status: user.status,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update user role (user / admin)
// @route   PUT /api/admin/users/:id/role
// @access  Private/Admin
exports.updateUserRole = async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!['user', 'admin'].includes(role)) {
      return res.status(400).json({ success: false, message: 'Invalid role value.' });
    }

    if (req.params.id === req.user.id && role !== 'admin') {
      return res.status(400).json({
        success: false,
        message: 'Administrators cannot remove their own admin privileges.',
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    user.role = role;
    await user.save();

    res.status(200).json({
      success: true,
      message: `User role updated to ${role}.`,
      data: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a user and their records
// @route   DELETE /api/admin/users/:id
// @access  Private/Admin
exports.deleteUser = async (req, res, next) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'Administrators cannot delete their own account from the admin panel.',
      });
    }

    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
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
      message: `User ${user.email} and their records have been deleted.`,
    });
  } catch (error) {
    next(error);
  }
};
