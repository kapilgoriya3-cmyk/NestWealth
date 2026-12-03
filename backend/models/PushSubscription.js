const mongoose = require('mongoose');

const pushSubscriptionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    endpoint: {
      type: String,
      required: [true, 'Push subscription endpoint is required'],
      unique: true,
      trim: true,
      maxlength: 2000,
    },
    keys: {
      p256dh: {
        type: String,
        required: [true, 'Push subscription p256dh key is required'],
        trim: true,
      },
      auth: {
        type: String,
        required: [true, 'Push subscription auth key is required'],
        trim: true,
      },
    },
    userAgent: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastSuccessAt: {
      type: Date,
      default: null,
    },
    failureCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

pushSubscriptionSchema.index({ userId: 1, isActive: 1, updatedAt: -1 });

const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);

module.exports = PushSubscription;

