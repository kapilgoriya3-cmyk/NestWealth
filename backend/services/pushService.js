const mongoose = require('mongoose');
const webpush = require('web-push');
const PushSubscription = require('../models/PushSubscription');

let pushClient = webpush;
let lastConfiguredSignature = null;

const canQuerySubscriptionModel = () =>
  mongoose.connection.readyState === 1 || PushSubscription.find !== mongoose.Model.find;

const getVapidConfig = () => {
  const publicKey = process.env.VAPID_PUBLIC_KEY ? process.env.VAPID_PUBLIC_KEY.trim() : '';
  const privateKey = process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PRIVATE_KEY.trim() : '';
  const subject = process.env.VAPID_SUBJECT ? process.env.VAPID_SUBJECT.trim() : '';

  if (!publicKey || !privateKey || !subject) {
    return null;
  }

  return { publicKey, privateKey, subject };
};

/**
 * Ensure web-push is configured with current VAPID credentials.
 * Returns null gracefully when VAPID env vars are absent or invalid.
 */
const ensureVapidConfigured = () => {
  const config = getVapidConfig();
  if (!config) {
    lastConfiguredSignature = null;
    return null;
  }

  const signature = `${config.subject}|${config.publicKey}|${config.privateKey}`;
  if (lastConfiguredSignature !== signature) {
    try {
      pushClient.setVapidDetails(config.subject, config.publicKey, config.privateKey);
      lastConfiguredSignature = signature;
    } catch (err) {
      lastConfiguredSignature = null;
      console.warn('Web Push disabled due to invalid VAPID configuration:', err.message);
      return null;
    }
  }

  return config;
};

const isPushConfigured = () => Boolean(ensureVapidConfigured());

const getPublicVapidKey = () => {
  const config = ensureVapidConfigured();
  return config ? config.publicKey : null;
};

const buildPushPayload = ({
  title = 'NestWealth',
  body = '',
  actionUrl = '/notifications',
  tag = 'nestwealth-notification',
  type = 'system',
} = {}) =>
  JSON.stringify({
    title: String(title || 'NestWealth').slice(0, 140),
    body: String(body || '').slice(0, 500),
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: String(tag || 'nestwealth-notification').slice(0, 120),
    data: {
      actionUrl:
        typeof actionUrl === 'string' && actionUrl.startsWith('/') && !actionUrl.startsWith('//')
          ? actionUrl
          : '/notifications',
      type: String(type || 'system'),
    },
  });

const sendToSingleSubscription = async (sub, serializedPayload) => {
  const subscriptionTarget = {
    endpoint: sub.endpoint,
    keys: {
      p256dh: sub.keys.p256dh,
      auth: sub.keys.auth,
    },
  };

  try {
    await pushClient.sendNotification(subscriptionTarget, serializedPayload);
    try {
      await PushSubscription.updateOne(
        { _id: sub._id },
        { $set: { lastSuccessAt: new Date(), failureCount: 0, isActive: true } }
      );
    } catch {
      // Best-effort metadata update
    }
    return 'sent';
  } catch (err) {
    const statusCode = err?.statusCode;
    try {
      if (statusCode === 404 || statusCode === 410) {
        await PushSubscription.deleteOne({ _id: sub._id });
        return 'removed';
      }

      await PushSubscription.updateOne(
        { _id: sub._id },
        { $inc: { failureCount: 1 } }
      );
    } catch {
      // Never allow subscription bookkeeping errors to crash push delivery
    }
    return statusCode === 404 || statusCode === 410 ? 'removed' : 'failed';
  }
};

/**
 * Send a Web Push notification to all active subscribed devices for a user.
 * Never throws on gateway or configuration errors so callers cannot crash.
 */
const sendPushToUser = async (userId, payload) => {
  if (!userId) {
    return {
      configured: isPushConfigured(),
      totalDevices: 0,
      sent: 0,
      removed: 0,
      failed: 0,
    };
  }

  const config = ensureVapidConfigured();
  if (!config) {
    return {
      configured: false,
      totalDevices: 0,
      sent: 0,
      removed: 0,
      failed: 0,
    };
  }

  try {
    if (!canQuerySubscriptionModel()) {
      return {
        configured: true,
        totalDevices: 0,
        sent: 0,
        removed: 0,
        failed: 0,
      };
    }

    const subscriptions = await PushSubscription.find({ userId, isActive: true });
    if (!subscriptions || subscriptions.length === 0) {
      return {
        configured: true,
        totalDevices: 0,
        sent: 0,
        removed: 0,
        failed: 0,
      };
    }

    const serialized =
      typeof payload === 'string' ? payload : buildPushPayload(payload);

    const outcomes = await Promise.all(
      subscriptions.map((sub) => sendToSingleSubscription(sub, serialized))
    );

    const sent = outcomes.filter((o) => o === 'sent').length;
    const removed = outcomes.filter((o) => o === 'removed').length;
    const failed = outcomes.filter((o) => o === 'failed').length;

    return {
      configured: true,
      totalDevices: subscriptions.length,
      sent,
      removed,
      failed,
    };
  } catch (err) {
    console.warn('Web Push delivery error:', err.message);
    return {
      configured: true,
      totalDevices: 0,
      sent: 0,
      removed: 0,
      failed: 0,
    };
  }
};

const resetVapidCacheForTests = () => {
  lastConfiguredSignature = null;
};

const setPushClientForTests = (client) => {
  pushClient = client || webpush;
  lastConfiguredSignature = null;
};

module.exports = {
  isPushConfigured,
  getPublicVapidKey,
  buildPushPayload,
  sendPushToUser,
  resetVapidCacheForTests,
  setPushClientForTests,
};
