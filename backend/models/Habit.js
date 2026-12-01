const mongoose = require('mongoose');

const habitSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: [true, 'Please provide habit name'],
      trim: true,
    },
    frequency: {
      type: String,
      enum: ['Daily', 'Weekly', 'Monthly'],
      default: 'Daily',
    },
    streak: {
      type: Number,
      default: 0,
    },
    streakUnit: {
      type: String,
      enum: ['days', 'weeks', 'months'],
      default: 'days',
    },
    status: {
      type: String,
      enum: ['Completed', 'Pending'],
      default: 'Pending',
    },
    icon: {
      type: String,
      default: '₹',
    },
    lastCompletedDate: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('Habit', habitSchema);
