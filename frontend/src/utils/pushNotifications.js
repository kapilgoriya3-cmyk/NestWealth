const resolveEnv = (env = {}) => {
  const win = env.win !== undefined ? env.win : typeof window !== 'undefined' ? window : undefined;
  const nav = env.nav !== undefined ? env.nav : typeof navigator !== 'undefined' ? navigator : undefined;
  const notificationApi =
    env.notificationApi !== undefined
      ? env.notificationApi
      : typeof Notification !== 'undefined'
        ? Notification
        : win?.Notification;

  return { win, nav, notificationApi };
};

/**
 * Convert a URL-safe base64 VAPID public key string into a Uint8Array
 * suitable for PushManager.subscribe({ applicationServerKey }).
 */
export const urlBase64ToUint8Array = (base64String) => {
  if (!base64String || typeof base64String !== 'string') {
    throw new Error('A valid VAPID public key string is required.');
  }

  const normalized = base64String.trim();
  const padding = '='.repeat((4 - (normalized.length % 4)) % 4);
  const base64 = (normalized + padding).replace(/-/g, '+').replace(/_/g, '/');

  const decoder =
    typeof atob === 'function'
      ? atob
      : (str) => Buffer.from(str, 'base64').toString('binary');

  const rawData = decoder(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

const subscriptionMatchesPublicKey = (subscription, publicKey) => {
  const existingKey = subscription?.options?.applicationServerKey;
  if (!existingKey) return true;

  try {
    const existingBytes = new Uint8Array(existingKey);
    const targetBytes = urlBase64ToUint8Array(publicKey);
    if (existingBytes.length !== targetBytes.length) return false;
    for (let i = 0; i < existingBytes.length; i += 1) {
      if (existingBytes[i] !== targetBytes[i]) return false;
    }
    return true;
  } catch {
    return false;
  }
};

const ensureSubscribedAndSync = async ({ registration, publicKey, notificationsApi, nav }) => {
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !subscriptionMatchesPublicKey(subscription, publicKey)) {
    try {
      await subscription.unsubscribe();
    } catch {
      // Ignore cleanup error before re-subscribing
    }
    subscription = null;
  }

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const subJson =
    typeof subscription?.toJSON === 'function' ? subscription.toJSON() : subscription;

  if (!subJson?.endpoint || !subJson?.keys?.p256dh || !subJson?.keys?.auth) {
    return {
      success: false,
      status: 'invalid_subscription',
      message: 'Browser returned an incomplete push subscription.',
    };
  }

  const saveRes = await notificationsApi.subscribePush({
    endpoint: subJson.endpoint,
    keys: {
      p256dh: subJson.keys.p256dh,
      auth: subJson.keys.auth,
    },
    userAgent: nav?.userAgent || '',
  });

  return {
    success: true,
    status: 'subscribed',
    permission: 'granted',
    subscription: subJson,
    data: saveRes?.data,
  };
};

/**
 * Detect whether the current browser/context supports Web Push + Notifications + Service Workers.
 */
export const getPushCapabilities = (env = {}) => {
  const { win, nav, notificationApi } = resolveEnv(env);

  if (!win || !nav) {
    return { supported: false, reason: 'Browser environment unavailable.' };
  }

  if (win.isSecureContext === false) {
    return {
      supported: false,
      reason: 'Push notifications require HTTPS (secure context).',
    };
  }

  const hasNotification = Boolean(notificationApi) || 'Notification' in win;
  const hasServiceWorker = 'serviceWorker' in nav;
  const hasPushManager = 'PushManager' in win;

  if (!hasNotification || !hasServiceWorker || !hasPushManager) {
    return {
      supported: false,
      reason:
        'This browser does not support Web Push notifications. Use Chrome on Android or a supported modern browser.',
    };
  }

  return { supported: true, reason: '' };
};

/**
 * Read current browser notification permission without prompting the user.
 */
export const getNotificationPermission = (env = {}) => {
  const { notificationApi } = resolveEnv(env);
  if (!notificationApi) return 'unsupported';
  return notificationApi.permission || 'default';
};

/**
 * Resolve an active Service Worker registration if present, timing out cleanly
 * if no Service Worker is registered (e.g. during Vite development mode).
 */
export const getServiceWorkerRegistration = async (env = {}, timeoutMs = 4000) => {
  const { nav } = resolveEnv(env);
  if (!nav?.serviceWorker) return null;

  let registration = null;
  if (typeof nav.serviceWorker.getRegistration === 'function') {
    registration = await nav.serviceWorker.getRegistration('/');
  }
  if (!registration && typeof nav.serviceWorker.getRegistrations === 'function') {
    const regs = await nav.serviceWorker.getRegistrations();
    registration = regs?.[0] || null;
  }

  if (!registration) {
    return null;
  }

  if (registration.active || !nav.serviceWorker.ready) {
    return registration;
  }

  let timerId;
  try {
    const readyReg = await Promise.race([
      nav.serviceWorker.ready,
      new Promise((_, reject) => {
        timerId = setTimeout(
          () => reject(new Error('Service worker activation timed out.')),
          timeoutMs
        );
      }),
    ]);
    return readyReg || registration;
  } finally {
    if (timerId) clearTimeout(timerId);
  }
};

/**
 * Retrieve any active PushSubscription on the current browser without prompting.
 */
export const getExistingPushSubscription = async (env = {}) => {
  const { supported } = getPushCapabilities(env);
  if (!supported) return null;

  try {
    const registration = await getServiceWorkerRegistration(env);
    if (!registration?.pushManager) return null;
    return await registration.pushManager.getSubscription();
  } catch {
    return null;
  }
};

/**
 * Gather passive browser + backend push status for display in Settings.
 * Never triggers Notification.requestPermission().
 */
export const getPushOverview = async (notificationsApi, env = {}) => {
  const capabilities = getPushCapabilities(env);
  const permission = getNotificationPermission(env);
  const existingSub = capabilities.supported ? await getExistingPushSubscription(env) : null;

  let serverConfigured = false;
  let serverSubscribed = false;
  let deviceCount = 0;
  let devices = [];
  let statusError = '';

  try {
    const res = await notificationsApi.getPushStatus();
    const data = res?.data || {};
    serverConfigured = Boolean(data.configured);
    serverSubscribed = Boolean(data.subscribed);
    deviceCount = Number(data.deviceCount || 0);
    devices = Array.isArray(data.devices) ? data.devices : [];
  } catch (err) {
    statusError =
      err?.response?.data?.message || 'Unable to verify server push status right now.';
  }

  return {
    supported: capabilities.supported,
    unsupportedReason: capabilities.reason,
    permission,
    browserSubscribed: Boolean(existingSub),
    browserEndpoint: existingSub?.endpoint || null,
    serverConfigured,
    serverSubscribed,
    deviceCount,
    devices,
    statusError,
  };
};

/**
 * Request permission on explicit user interaction, subscribe via PushManager,
 * and register the device subscription with the NestWealth backend.
 */
export const enablePushNotifications = async (notificationsApi, env = {}) => {
  const { nav, notificationApi } = resolveEnv(env);
  const capabilities = getPushCapabilities(env);
  if (!capabilities.supported) {
    return {
      success: false,
      status: 'unsupported',
      message: capabilities.reason,
    };
  }

  let permission = getNotificationPermission(env);
  if (permission === 'denied') {
    return {
      success: false,
      status: 'denied',
      message:
        'Notifications are blocked in browser settings. Allow notifications for NestWealth and try again.',
    };
  }

  if (permission !== 'granted') {
    permission = await notificationApi.requestPermission();
    if (permission !== 'granted') {
      return {
        success: false,
        status: permission,
        message:
          permission === 'denied'
            ? 'Notification permission was denied. Enable it in browser site settings if you change your mind.'
            : 'Notification permission was dismissed before granting access.',
      };
    }
  }

  const registration = await getServiceWorkerRegistration(env);
  if (!registration?.pushManager) {
    return {
      success: false,
      status: 'sw_unavailable',
      message:
        'Service Worker is not active yet. Push subscriptions require the production PWA build or an active Service Worker.',
    };
  }

  let publicKey;
  try {
    const keyRes = await notificationsApi.getVapidPublicKey();
    publicKey = keyRes?.data?.publicKey;
    if (!publicKey) {
      return {
        success: false,
        status: 'unconfigured',
        message: 'Push notifications are not configured on the server.',
      };
    }
  } catch (err) {
    return {
      success: false,
      status: 'unconfigured',
      message:
        err?.response?.data?.message || 'Unable to retrieve push configuration from server.',
    };
  }

  return ensureSubscribedAndSync({
    registration,
    publicKey,
    notificationsApi,
    nav,
  });
};

/**
 * Silently synchronize an already-granted browser push subscription after authentication.
 * Never prompts the user for notification permission.
 */
export const syncExistingPushSubscription = async (notificationsApi, env = {}) => {
  try {
    const { nav } = resolveEnv(env);
    const capabilities = getPushCapabilities(env);
    if (!capabilities.supported || getNotificationPermission(env) !== 'granted') {
      return { synced: false, reason: 'not_granted' };
    }

    const registration = await getServiceWorkerRegistration(env);
    if (!registration?.pushManager) {
      return { synced: false, reason: 'sw_unavailable' };
    }

    const keyRes = await notificationsApi.getVapidPublicKey();
    const publicKey = keyRes?.data?.publicKey;
    if (!publicKey) {
      return { synced: false, reason: 'unconfigured' };
    }

    const res = await ensureSubscribedAndSync({
      registration,
      publicKey,
      notificationsApi,
      nav,
    });
    return { synced: Boolean(res?.success), ...res };
  } catch {
    return { synced: false, reason: 'sync_error' };
  }
};

/**
 * Ensure browser Web Push permission & active subscription when a user explicitly opts into
 * a planner reminder, while never blocking saving the in-app reminder if push is unavailable.
 */
export const ensurePushForReminderOptIn = async (notificationsApi, env = {}) => {
  const capabilities = getPushCapabilities(env);
  if (!capabilities.supported) {
    return {
      pushEnabled: false,
      status: 'unsupported',
      message: capabilities.reason,
    };
  }

  const currentPermission = getNotificationPermission(env);
  if (currentPermission === 'granted') {
    const existing = await getExistingPushSubscription(env);
    if (existing) {
      const syncRes = await syncExistingPushSubscription(notificationsApi, env);
      return {
        pushEnabled: Boolean(syncRes.synced),
        status: syncRes.synced ? 'subscribed' : 'granted_sync_pending',
        message: '',
      };
    }
  }

  const res = await enablePushNotifications(notificationsApi, env);
  return {
    pushEnabled: Boolean(res.success),
    status: res.status,
    message: res.message || '',
  };
};

/**
 * Unsubscribe the current browser device from both backend and browser PushManager.
 */
export const disablePushNotifications = async (notificationsApi, env = {}) => {
  const existingSub = await getExistingPushSubscription(env);
  if (!existingSub) {
    return { success: true, unsubscribed: false };
  }

  try {
    await notificationsApi.unsubscribePush(existingSub.endpoint);
  } catch (err) {
    // Proceed to local browser unsubscribe if backend already cleaned expired endpoint
    if (err?.response?.status !== 404) {
      throw err;
    }
  }

  await existingSub.unsubscribe();
  return { success: true, unsubscribed: true };
};

export const sendTestPushNotification = async (notificationsApi) =>
  notificationsApi.sendTestPush();

