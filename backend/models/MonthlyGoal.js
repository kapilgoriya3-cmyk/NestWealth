const mongoose = require('mongoose');

const PLANNER_CATEGORIES = ['Personal', 'Learning', 'Health', 'Finance', 'Work', 'Other'];
const PLANNER_PRIORITIES = ['Low', 'Medium', 'High'];
const GOAL_STATUSES = ['Not Started', 'In Progress', 'Completed', 'Paused'];

const monthlyGoalSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Please provide a goal title'],
      trim: true,
      maxlength: [140, 'Goal title cannot exceed 140 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    category: {
      type: String,
      enum: PLANNER_CATEGORIES,
      default: 'Personal',
    },
    startDate: {
      type: Date,
      required: [true, 'Please provide a start date'],
    },
    targetDate: {
      type: Date,
      required: [true, 'Please provide a target date'],
    },
    priority: {
      type: String,
      enum: PLANNER_PRIORITIES,
      default: 'Medium',
    },
    targetValue: {
      type: Number,
      default: null,
      min: [1, 'Target value must be at least 1'],
    },
    currentValue: {
      type: Number,
      default: 0,
      min: [0, 'Current value cannot be negative'],
    },
    unit: {
      type: String,
      trim: true,
      default: '',
      maxlength: [30, 'Unit cannot exceed 30 characters'],
    },
    status: {
      type: String,
      enum: GOAL_STATUSES,
      default: 'In Progress',
    },
    reminderEnabled: {
      type: Boolean,
      default: false,
    },
    reminderDate: {
      type: String,
      trim: true,
      default: '',
    },
    reminderTime: {
      type: String,
      trim: true,
      default: '',
    },
    reminderTimezone: {
      type: String,
      trim: true,
      default: 'UTC',
    },
    reminderAt: {
      type: Date,
      default: null,
      index: true,
    },
    reminderProcessingAt: {
      type: Date,
      default: null,
    },
    reminderSentAt: {
      type: Date,
      default: null,
    },
    reminderKey: {
      type: String,
      trim: true,
      default: '',
    },
  },
  {
    timestamps: true,
  }
);

monthlyGoalSchema.index({ reminderEnabled: 1, status: 1, reminderSentAt: 1, reminderAt: 1 });

module.exports = mongoose.model('MonthlyGoal', monthlyGoalSchema);
module.exports.PLANNER_CATEGORIES = PLANNER_CATEGORIES;
module.exports.PLANNER_PRIORITIES = PLANNER_PRIORITIES;
module.exports.GOAL_STATUSES = GOAL_STATUSES;
