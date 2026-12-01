const mongoose = require('mongoose');
const { PLANNER_CATEGORIES, PLANNER_PRIORITIES } = require('./MonthlyGoal');

const TASK_STATUSES = ['Pending', 'Completed', 'Skipped'];

const plannerTaskSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Please provide a task title'],
      trim: true,
      maxlength: [160, 'Task title cannot exceed 160 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    date: {
      type: Date,
      required: [true, 'Please provide a scheduled date'],
      index: true,
    },
    dateKey: {
      type: String,
      required: true,
      index: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'dateKey must be YYYY-MM-DD'],
    },
    startTime: {
      type: String,
      trim: true,
      default: '',
    },
    durationMinutes: {
      type: Number,
      default: 30,
      min: [5, 'Duration must be at least 5 minutes'],
      max: [1440, 'Duration cannot exceed 1440 minutes'],
    },
    category: {
      type: String,
      enum: PLANNER_CATEGORIES,
      default: 'Personal',
    },
    priority: {
      type: String,
      enum: PLANNER_PRIORITIES,
      default: 'Medium',
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'Pending',
    },
    monthlyGoal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MonthlyGoal',
      default: null,
      index: true,
    },
    weeklyMilestone: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'WeeklyMilestone',
      default: null,
      index: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    reminderEnabled: {
      type: Boolean,
      default: false,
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

plannerTaskSchema.index({ user: 1, dateKey: 1 });
plannerTaskSchema.index({ reminderEnabled: 1, status: 1, reminderSentAt: 1, reminderAt: 1 });

module.exports = mongoose.model('PlannerTask', plannerTaskSchema);
module.exports.TASK_STATUSES = TASK_STATUSES;
