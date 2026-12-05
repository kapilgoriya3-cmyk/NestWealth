import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  urlBase64ToUint8Array,
  getPushCapabilities,
  getPushOverview,
  enablePushNotifications,
  disablePushNotifications,
  sendTestPushNotification,
  syncExistingPushSubscription,
  ensurePushForReminderOptIn,
} from '../src/utils/pushNotifications.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');

test('urlBase64ToUint8Array decodes URL-safe VAPID keys cleanly', () => {
  // "Hello!" in base64url is "SGVsbG8h"
  const bytes = urlBase64ToUint8Array('SGVsbG8h');
  assert.equal(bytes instanceof Uint8Array, true);
  assert.equal(Buffer.from(bytes).toString('utf8'), 'Hello!');
});

test('Push capability check handles unsupported browsers and insecure contexts gracefully', async () => {
  const missingApiEnv = {
    win: { isSecureContext: true },
    nav: {},
    notificationApi: null,
  };
  const cap1 = getPushCapabilities(missingApiEnv);
  assert.equal(cap1.supported, false);
  assert.match(cap1.reason, /does not support/i);

  const insecureEnv = {
    win: { isSecureContext: false, PushManager: function () {} },
    nav: { serviceWorker: {} },
    notificationApi: { permission: 'default' },
  };
  const cap2 = getPushCapabilities(insecureEnv);
  assert.equal(cap2.supported, false);
  assert.match(cap2.reason, /HTTPS/i);

  const enableUnsupported = await enablePushNotifications({}, missingApiEnv);
  assert.equal(enableUnsupported.success, false);
  assert.equal(enableUnsupported.status, 'unsupported');
});

test('getPushOverview detects existing subscription without prompting permission', async () => {
  let promptCalls = 0;
  const mockSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/existing-device',
    toJSON() {
      return {
        endpoint: this.endpoint,
        keys: { p256dh: 'P'.repeat(40), auth: 'A'.repeat(16) },
      };
    },
  };

  const env = {
    win: { isSecureContext: true, PushManager: function () {}, Notification: {} },
    nav: {
      serviceWorker: {
        getRegistration: async () => ({
          active: true,
          pushManager: { getSubscription: async () => mockSub },
        }),
      },
    },
    notificationApi: {
      permission: 'granted',
      requestPermission: async () => {
        promptCalls += 1;
        return 'granted';
      },
    },
  };

  const mockApi = {
    getPushStatus: async () => ({
      data: {
        configured: true,
        subscribed: true,
        deviceCount: 2,
        devices: [{ _id: 'd1' }, { _id: 'd2' }],
      },
    }),
  };

  const overview = await getPushOverview(mockApi, env);
  assert.equal(promptCalls, 0);
  assert.equal(overview.supported, true);
  assert.equal(overview.permission, 'granted');
  assert.equal(overview.browserSubscribed, true);
  assert.equal(overview.serverConfigured, true);
  assert.equal(overview.deviceCount, 2);
});

test('enablePushNotifications handles permission denied gracefully without subscribing', async () => {
  let subscribedCalled = false;
  let apiCalled = false;

  const makeEnv = (initialPermission, requestResult = 'denied') => ({
    win: { isSecureContext: true, PushManager: function () {}, Notification: {} },
    nav: {
      serviceWorker: {
        getRegistration: async () => ({
          active: true,
          pushManager: {
            getSubscription: async () => null,
            subscribe: async () => {
              subscribedCalled = true;
              return {};
            },
          },
        }),
      },
    },
    notificationApi: {
      permission: initialPermission,
      requestPermission: async () => requestResult,
    },
  });

  const mockApi = {
    getVapidPublicKey: async () => {
      apiCalled = true;
      return { data: { publicKey: 'SGVsbG8h' } };
    },
  };

  // Already denied
  const alreadyDenied = await enablePushNotifications(mockApi, makeEnv('denied'));
  assert.equal(alreadyDenied.success, false);
  assert.equal(alreadyDenied.status, 'denied');
  assert.equal(subscribedCalled, false);
  assert.equal(apiCalled, false);

  // Denied during explicit prompt
  const deniedPrompt = await enablePushNotifications(mockApi, makeEnv('default', 'denied'));
  assert.equal(deniedPrompt.success, false);
  assert.equal(deniedPrompt.status, 'denied');
  assert.equal(subscribedCalled, false);
});

test('enablePushNotifications, disablePushNotifications, and sendTestPushNotification integrate cleanly', async () => {
  const calls = [];
  let activeSub = null;

  const createdSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/new-android',
    toJSON() {
      return {
        endpoint: this.endpoint,
        keys: { p256dh: 'K'.repeat(40), auth: 'R'.repeat(16) },
      };
    },
    unsubscribe: async () => {
      calls.push('browser_unsubscribe');
      activeSub = null;
      return true;
    },
  };

  const env = {
    win: { isSecureContext: true, PushManager: function () {}, Notification: {} },
    nav: {
      userAgent: 'Android Chrome Test',
      serviceWorker: {
        getRegistration: async () => ({
          active: true,
          pushManager: {
            getSubscription: async () => activeSub,
            subscribe: async (opts) => {
              calls.push(['pushManager_subscribe', opts.userVisibleOnly, opts.applicationServerKey instanceof Uint8Array]);
              activeSub = createdSub;
              return createdSub;
            },
          },
        }),
      },
    },
    notificationApi: {
      permission: 'default',
      requestPermission: async () => {
        calls.push('requestPermission');
        return 'granted';
      },
    },
  };

  const mockApi = {
    getVapidPublicKey: async () => {
      calls.push('getVapidPublicKey');
      return { data: { publicKey: 'SGVsbG8h' } };
    },
    subscribePush: async (payload) => {
      calls.push(['subscribePush', payload]);
      return { data: { success: true } };
    },
    unsubscribePush: async (endpoint) => {
      calls.push(['unsubscribePush', endpoint]);
      return { data: { success: true } };
    },
    sendTestPush: async () => {
      calls.push('sendTestPush');
      return { data: { success: true, delivery: { sent: 1 } } };
    },
  };

  const enableRes = await enablePushNotifications(mockApi, env);
  assert.equal(enableRes.success, true);
  assert.equal(enableRes.permission, 'granted');
  assert.equal(enableRes.subscription.endpoint, createdSub.endpoint);
  assert.deepEqual(calls[0], 'requestPermission');
  assert.deepEqual(calls[1], 'getVapidPublicKey');
  assert.deepEqual(calls[2], ['pushManager_subscribe', true, true]);
  assert.equal(calls[3][0], 'subscribePush');
  assert.equal(calls[3][1].endpoint, createdSub.endpoint);

  // Re-running when browser already has an active subscription syncs without re-subscribing PushManager
  const prevLen = calls.length;
  const resyncRes = await enablePushNotifications(mockApi, env);
  assert.equal(resyncRes.success, true);
  assert.equal(calls.slice(prevLen).some((c) => Array.isArray(c) && c[0] === 'pushManager_subscribe'), false);
  assert.equal(calls[calls.length - 1][0], 'subscribePush');

  // Send test notification
  const testRes = await sendTestPushNotification(mockApi);
  assert.equal(testRes.data.delivery.sent, 1);

  // Unsubscribe removes both backend and browser subscription
  const disableRes = await disablePushNotifications(mockApi, env);
  assert.equal(disableRes.success, true);
  assert.equal(disableRes.unsubscribed, true);
  assert.equal(activeSub, null);
  assert.deepEqual(calls[calls.length - 2], ['unsubscribePush', createdSub.endpoint]);
  assert.equal(calls[calls.length - 1], 'browser_unsubscribe');
});

test('api.js exposes notificationsAPI push endpoints and Settings does not request permission on mount', () => {
  const apiSource = fs.readFileSync(path.join(frontendDir, 'src', 'services', 'api.js'), 'utf8');
  for (const method of [
    'getVapidPublicKey',
    'subscribePush',
    'unsubscribePush',
    'getPushStatus',
    'sendTestPush',
  ]) {
    assert.match(apiSource, new RegExp(`\\b${method}:`));
  }

  const settingsSource = fs.readFileSync(
    path.join(frontendDir, 'src', 'pages', 'Settings.jsx'),
    'utf8'
  );
  assert.doesNotMatch(settingsSource, /requestPermission\(/);
  assert.match(settingsSource, /Phone Push Notifications/);
  for (const key of [
    'pushPlannerReminders',
    'pushSavingsGoals',
    'pushBudgetAlerts',
    'pushTransactions',
  ]) {
    assert.match(settingsSource, new RegExp(key));
  }

  const dailyTasksSource = fs.readFileSync(
    path.join(frontendDir, 'src', 'components', 'Planner', 'DailyTasksTab.jsx'),
    'utf8'
  );
  const monthlyGoalsSource = fs.readFileSync(
    path.join(frontendDir, 'src', 'components', 'Planner', 'MonthlyGoalsTab.jsx'),
    'utf8'
  );
  assert.match(dailyTasksSource, /PlannerReminderBox/);
  assert.match(monthlyGoalsSource, /PlannerReminderBox/);
});

test('syncExistingPushSubscription never prompts when default and re-subscribes silently when VAPID key mismatches', async () => {
  let promptCalls = 0;
  let unsubscribedOld = false;
  let subscribedNewKey = null;
  let syncedPayload = null;

  // 1. Default permission -> returns silently without requesting permission
  const defaultRes = await syncExistingPushSubscription(
    {
      getVapidPublicKey: async () => {
        throw new Error('Should not be called');
      },
    },
    {
      win: { isSecureContext: true, PushManager: function () {}, Notification: {} },
      nav: { serviceWorker: {} },
      notificationApi: {
        permission: 'default',
        requestPermission: async () => {
          promptCalls += 1;
          return 'granted';
        },
      },
    }
  );
  assert.equal(defaultRes.synced, false);
  assert.equal(promptCalls, 0);

  // 2. Granted permission with mismatched VAPID key -> unsubscribes stale sub and re-subscribes
  const oldSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/old-key-sub',
    options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
    unsubscribe: async () => {
      unsubscribedOld = true;
      return true;
    },
  };
  const newSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/new-key-sub',
    toJSON() {
      return {
        endpoint: this.endpoint,
        keys: { p256dh: 'N'.repeat(40), auth: 'K'.repeat(16) },
      };
    },
  };

  const syncRes = await syncExistingPushSubscription(
    {
      getVapidPublicKey: async () => ({ data: { publicKey: 'SGVsbG8h' } }),
      subscribePush: async (payload) => {
        syncedPayload = payload;
        return { data: { success: true } };
      },
    },
    {
      win: { isSecureContext: true, PushManager: function () {}, Notification: {} },
      nav: {
        userAgent: 'Android PWA',
        serviceWorker: {
          getRegistration: async () => ({
            active: true,
            pushManager: {
              getSubscription: async () => oldSub,
              subscribe: async ({ applicationServerKey }) => {
                subscribedNewKey = Buffer.from(applicationServerKey).toString('utf8');
                return newSub;
              },
            },
          }),
        },
      },
      notificationApi: {
        permission: 'granted',
        requestPermission: async () => {
          promptCalls += 1;
          return 'granted';
        },
      },
    }
  );

  assert.equal(promptCalls, 0);
  assert.equal(unsubscribedOld, true);
  assert.equal(subscribedNewKey, 'Hello!');
  assert.equal(syncRes.synced, true);
  assert.equal(syncedPayload.endpoint, newSub.endpoint);
});

test('ensurePushForReminderOptIn requests permission on explicit action and preserves in-app fallback if denied', async () => {
  const deniedEnv = {
    win: { isSecureContext: true, PushManager: function () {}, Notification: {} },
    nav: { serviceWorker: { getRegistration: async () => null } },
    notificationApi: {
      permission: 'default',
      requestPermission: async () => 'denied',
    },
  };

  const deniedOutcome = await ensurePushForReminderOptIn({}, deniedEnv);
  assert.equal(deniedOutcome.pushEnabled, false);
  assert.equal(deniedOutcome.status, 'denied');

  const grantedSub = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/optin-sub',
    toJSON() {
      return {
        endpoint: this.endpoint,
        keys: { p256dh: 'M'.repeat(40), auth: 'T'.repeat(16) },
      };
    },
  };

  const grantedEnv = {
    win: { isSecureContext: true, PushManager: function () {}, Notification: {} },
    nav: {
      userAgent: 'Android Chrome PWA',
      serviceWorker: {
        getRegistration: async () => ({
          active: true,
          pushManager: {
            getSubscription: async () => null,
            subscribe: async () => grantedSub,
          },
        }),
      },
    },
    notificationApi: {
      permission: 'default',
      requestPermission: async () => 'granted',
    },
  };

  const grantedOutcome = await ensurePushForReminderOptIn(
    {
      getVapidPublicKey: async () => ({ data: { publicKey: 'SGVsbG8h' } }),
      subscribePush: async () => ({ data: { success: true } }),
    },
    grantedEnv
  );
  assert.equal(grantedOutcome.pushEnabled, true);
  assert.equal(grantedOutcome.status, 'subscribed');
});

test('Planner reminder components import Bell and every rendered JSX component tag', () => {
  for (const relPath of [
    'src/components/Planner/DailyTasksTab.jsx',
    'src/components/Planner/MonthlyGoalsTab.jsx',
    'src/components/Planner/PlannerReminderBox.jsx',
  ]) {
    const src = fs.readFileSync(path.join(frontendDir, relPath), 'utf8');
    const tags = [...new Set([...src.matchAll(/<([A-Z][A-Za-z0-9_]*)\b/g)].map((m) => m[1]))];
    const lastImportIdx = Math.max(0, src.lastIndexOf('\nimport '));
    const importEnd = lastImportIdx ? src.indexOf(';', lastImportIdx) : 0;
    const importHeader = src.slice(0, importEnd + 1);

    for (const tag of tags) {
      const hasImportOrDecl =
        importHeader.includes(tag) ||
        src.includes(`const ${tag}`) ||
        src.includes(`function ${tag}`) ||
        src.includes(`class ${tag}`);
      assert.equal(hasImportOrDecl, true, `${relPath} must import or define <${tag} />`);
    }

    if (src.includes('<Bell')) {
      assert.match(importHeader, /\bBell\b/, `${relPath} renders <Bell /> and must import Bell`);
    }
  }
});
