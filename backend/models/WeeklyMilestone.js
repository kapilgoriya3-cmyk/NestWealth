const mongoose = require('mongoose');

const weeklyMilestoneSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    monthlyGoal: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'MonthlyGoal',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Please provide a milestone title'],
      trim: true,
      maxlength: [140, 'Milestone title cannot exceed 140 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [600, 'Description cannot exceed 600 characters'],
    },
    weekNumber: {
      type: Number,
      default: 1,
      min: [1, 'Week number must be at least 1'],
    },
    startDate: {
      type: Date,
      required: [true, 'Please provide a milestone start date'],
    },
    deadline: {
      type: Date,
      required: [true, 'Please provide a milestone deadline'],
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

weeklyMilestoneSchema.index({ reminderEnabled: 1, reminderSentAt: 1, reminderAt: 1 });

module.exports = mongoose.model('WeeklyMilestone', weeklyMilestoneSchema);
