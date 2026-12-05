import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  isExplicitAuthFailure,
  isStandalonePWA,
  resolveSessionRefreshFailure,
  shouldPersistSessionLocally,
} from '../src/utils/authSession.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDir = path.resolve(__dirname, '..');
const publicDir = path.join(frontendDir, 'public');
const distDir = path.join(frontendDir, 'dist');

const readPngDimensions = (filePath) => {
  const buf = fs.readFileSync(filePath);
  const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(buf.subarray(0, 8).equals(pngSig), true, `${filePath} must be a valid PNG`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
};

test('Web App Manifest, PNG icons, offline.html, and index.html PWA tags are valid and built into dist/', () => {
  const manifestRaw = fs.readFileSync(path.join(publicDir, 'manifest.webmanifest'), 'utf8');
  const manifest = JSON.parse(manifestRaw);

  assert.equal(manifest.short_name, 'NestWealth');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.theme_color, '#102A3D');
  assert.equal(manifest.background_color, '#F4F7FB');
  assert.equal(Array.isArray(manifest.icons), true);
  assert.equal(manifest.icons.length, 3);

  const expectedDims = {
    '/icons/icon-192.png': [192, 192, 'any'],
    '/icons/icon-512.png': [512, 512, 'any'],
    '/icons/icon-maskable-512.png': [512, 512, 'maskable'],
  };

  for (const icon of manifest.icons) {
    const [w, h, purpose] = expectedDims[icon.src];
    assert.equal(icon.type, 'image/png');
    assert.equal(icon.purpose, purpose);
    const rel = icon.src.replace(/^\//, '');
    const pubDim = readPngDimensions(path.join(publicDir, rel));
    assert.deepEqual([pubDim.width, pubDim.height], [w, h]);
    if (fs.existsSync(distDir)) {
      const distDim = readPngDimensions(path.join(distDir, rel));
      assert.deepEqual([distDim.width, distDim.height], [w, h]);
    }
  }

  const appleDim = readPngDimensions(path.join(publicDir, 'icons', 'apple-touch-icon.png'));
  assert.deepEqual([appleDim.width, appleDim.height], [180, 180]);

  const indexHtml = fs.readFileSync(path.join(frontendDir, 'index.html'), 'utf8');
  assert.match(indexHtml, /<link rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(indexHtml, /<meta name="theme-color" content="#102A3D"/);
  assert.match(indexHtml, /<meta name="apple-mobile-web-app-capable" content="yes"/);
  assert.match(indexHtml, /<link rel="apple-touch-icon" sizes="180x180" href="\/icons\/apple-touch-icon\.png"/);
  assert.match(indexHtml, /viewport-fit=cover/);

  const offlineHtml = fs.readFileSync(path.join(publicDir, 'offline.html'), 'utf8');
  assert.match(offlineHtml, /#102A3D/);
  assert.match(offlineHtml, /#10B981/);
  assert.match(offlineHtml, /offline/i);
});

test('Service Worker never caches API or authenticated requests and handles offline navigation safely', async () => {
  const swSource = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
  const listeners = {};
  const cacheStore = new Map();
  cacheStore.set('old-stale-cache-v0', new Map([['/old.js', 'stale']]));

  const makeCacheObj = (map) => ({
    addAll: async (urls) => {
      for (const u of urls) {
        map.set(u, { url: u, status: 200, ok: true, type: 'basic', body: `cached:${u}`, clone() { return this; } });
      }
    },
    put: async (req, res) => {
      const key = typeof req === 'string' ? req : new URL(req.url).pathname;
      map.set(key, res);
    },
    match: async (req) => {
      const key = typeof req === 'string' ? req : new URL(req.url).pathname;
      return map.get(key) || undefined;
    },
  });

  const cachesApi = {
    open: async (name) => {
      if (!cacheStore.has(name)) cacheStore.set(name, new Map());
      return makeCacheObj(cacheStore.get(name));
    },
    keys: async () => Array.from(cacheStore.keys()),
    delete: async (name) => cacheStore.delete(name),
    match: async (req) => {
      for (const map of cacheStore.values()) {
        const hit = await makeCacheObj(map).match(req);
        if (hit) return hit;
      }
      return undefined;
    },
  };

  let fetchCalls = 0;
  const mockGlobal = {
    location: { origin: 'https://nestwealth.app' },
    URL,
    Response: class MockResponse {
      constructor(body, init = {}) {
        this.body = body;
        this.status = init.status || 200;
        this.ok = this.status >= 200 && this.status < 300;
        this.type = 'basic';
      }
      clone() { return this; }
    },
    caches: cachesApi,
    skipWaiting: async () => {},
    clients: { claim: async () => {} },
    fetch: async () => {
      fetchCalls += 1;
      throw new Error('Network offline');
    },
    addEventListener: (name, fn) => {
      listeners[name] = fn;
    },
  };
  mockGlobal.self = mockGlobal;

  vm.runInNewContext(swSource, mockGlobal);

  // Install & activate
  let installPromise;
  listeners.install({ waitUntil: (p) => { installPromise = p; } });
  await installPromise;
  assert.equal(cacheStore.has('nestwealth-pwa-v1'), true);

  let activatePromise;
  listeners.activate({ waitUntil: (p) => { activatePromise = p; } });
  await activatePromise;
  assert.equal(cacheStore.has('old-stale-cache-v0'), false);

  const makeReq = (url, opts = {}) => ({
    url,
    method: opts.method || 'GET',
    mode: opts.mode || 'cors',
    headers: {
      has: (h) => Boolean(opts.headers && Object.keys(opts.headers).some((k) => k.toLowerCase() === h.toLowerCase())),
    },
  });

  // 1. Same-origin /api/* MUST NOT call event.respondWith
  let responded = false;
  listeners.fetch({
    request: makeReq('https://nestwealth.app/api/transactions', { headers: { Authorization: 'Bearer jwt' } }),
    respondWith: () => { responded = true; },
  });
  assert.equal(responded, false);

  // 2. Cross-origin Render API MUST NOT call event.respondWith
  listeners.fetch({
    request: makeReq('https://nestwealth.onrender.com/api/notifications', { headers: { Authorization: 'Bearer jwt' } }),
    respondWith: () => { responded = true; },
  });
  assert.equal(responded, false);

  // 3. POST request MUST NOT be intercepted
  listeners.fetch({
    request: makeReq('https://nestwealth.app/api/auth/login', { method: 'POST' }),
    respondWith: () => { responded = true; },
  });
  assert.equal(responded, false);

  // 4. Offline navigation falls back to cached /index.html shell (or /offline.html if shell removed)
  let navPromise;
  listeners.fetch({
    request: makeReq('https://nestwealth.app/planner', { mode: 'navigate' }),
    respondWith: (p) => { navPromise = p; },
  });
  const navRes = await navPromise;
  assert.equal(fetchCalls, 1);
  assert.equal(navRes.url, '/index.html');

  // If /index.html is absent from cache, falls back cleanly to /offline.html
  cacheStore.get('nestwealth-pwa-v1').delete('/index.html');
  listeners.fetch({
    request: makeReq('https://nestwealth.app/planner', { mode: 'navigate' }),
    respondWith: (p) => { navPromise = p; },
  });
  const offlineRes = await navPromise;
  assert.equal(offlineRes.url, '/offline.html');
});

test('Auth session refresh preserves stored tokens on network errors while clearing only on 401/403', () => {
  assert.equal(isExplicitAuthFailure({ response: { status: 401 } }), true);
  assert.equal(isExplicitAuthFailure({ response: { status: 403 } }), true);
  assert.equal(isExplicitAuthFailure({ response: { status: 503 } }), false);
  assert.equal(isExplicitAuthFailure(new Error('Network Error')), false);

  const offlineOutcome = resolveSessionRefreshFailure(new Error('Network Error'));
  assert.deepEqual(offlineOutcome, {
    shouldClearStoredAuth: false,
    sessionValidated: false,
    offlineAuthPending: true,
  });

  const gatewayOutcome = resolveSessionRefreshFailure({ response: { status: 502 } });
  assert.deepEqual(gatewayOutcome, {
    shouldClearStoredAuth: false,
    sessionValidated: false,
    offlineAuthPending: true,
  });

  const unauthorizedOutcome = resolveSessionRefreshFailure({ response: { status: 401 } });
  assert.deepEqual(unauthorizedOutcome, {
    shouldClearStoredAuth: true,
    sessionValidated: false,
    offlineAuthPending: false,
  });
});

test('Session persistence defaults to localStorage on normal login and standalone PWA across restarts', async () => {
  // 1. Login.jsx defaults rememberMe to true so standard email & Google logins persist
  const loginSource = fs.readFileSync(path.join(frontendDir, 'src', 'pages', 'Login.jsx'), 'utf8');
  assert.match(loginSource, /const \[rememberMe, setRememberMe\] = useState\(true\);/);

  // 2. Standalone PWA always uses localStorage even if rememberMe is false
  const desktopWin = {
    matchMedia: () => ({ matches: false }),
    navigator: { standalone: false },
  };
  const androidPwaWin = {
    matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
    navigator: { standalone: false },
  };
  const iosPwaWin = {
    matchMedia: () => ({ matches: false }),
    navigator: { standalone: true },
  };

  assert.equal(isStandalonePWA(desktopWin), false);
  assert.equal(isStandalonePWA(androidPwaWin), true);
  assert.equal(isStandalonePWA(iosPwaWin), true);

  assert.equal(shouldPersistSessionLocally(true, desktopWin), true);
  assert.equal(shouldPersistSessionLocally(false, desktopWin), false);
  assert.equal(shouldPersistSessionLocally(false, androidPwaWin), true);
  assert.equal(shouldPersistSessionLocally(false, iosPwaWin), true);

  // 3. Stored token in localStorage survives clearing sessionStorage (PWA close/swipe/reboot)
  const makeStorage = () => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
      clear: () => map.clear(),
    };
  };

  globalThis.localStorage = makeStorage();
  globalThis.sessionStorage = makeStorage();
  globalThis.window = {
    location: { pathname: '/' },
    dispatchEvent: () => {},
  };

  const api = await import('../src/services/api.js');
  localStorage.setItem('nestwealth_token', 'jwt-persist-123');
  localStorage.setItem('nestwealth_user', JSON.stringify({ _id: 'u1', email: 'test@example.com' }));

  // Simulate Android closing / swiping away PWA (sessionStorage is wiped)
  sessionStorage.clear();

  assert.equal(api.getStoredToken(), 'jwt-persist-123');
  assert.deepEqual(api.getStoredUser(), { _id: 'u1', email: 'test@example.com' });

  // Simulate request interceptor attaching Authorization header after restart
  const fulfilled = api.default.interceptors.request.handlers[0].fulfilled;
  const reqConfig = fulfilled({ headers: {} });
  assert.equal(reqConfig.headers.Authorization, 'Bearer jwt-persist-123');

  // Simulate explicit logout clearing both storages
  api.clearStoredAuth();
  assert.equal(api.getStoredToken(), null);
  assert.equal(api.getStoredUser(), null);
});

test('Service Worker handles push payloads and notificationclick deep links securely', async () => {
  const swSource = fs.readFileSync(path.join(publicDir, 'sw.js'), 'utf8');
  const listeners = {};
  const shownNotifications = [];
  let matchedClients = [];
  const openedWindows = [];

  const mockGlobal = {
    location: { origin: 'https://nestwealth.app' },
    URL,
    Response: class MockResponse {
      constructor(body, init = {}) {
        this.body = body;
        this.status = init.status || 200;
      }
      clone() {
        return this;
      }
    },
    caches: {
      open: async () => ({ addAll: async () => {}, put: async () => {}, match: async () => undefined }),
      keys: async () => [],
      delete: async () => true,
      match: async () => undefined,
    },
    registration: {
      showNotification: async (title, options) => {
        shownNotifications.push({ title, options });
      },
    },
    skipWaiting: async () => {},
    clients: {
      claim: async () => {},
      matchAll: async () => matchedClients,
      openWindow: async (url) => {
        openedWindows.push(url);
        return { url };
      },
    },
    fetch: async () => {
      throw new Error('offline');
    },
    addEventListener: (name, fn) => {
      listeners[name] = fn;
    },
  };
  mockGlobal.self = mockGlobal;

  vm.runInNewContext(swSource, mockGlobal);

  // 1. Valid JSON push event preserves fields & deep link
  let pushWait;
  listeners.push({
    data: {
      json: () => ({
        title: 'Task Reminder: Pay Rent',
        body: 'Due today at 09:00',
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        tag: 'planner-1',
        data: { actionUrl: '/planner?tab=tasks', type: 'planner' },
      }),
    },
    waitUntil: (p) => {
      pushWait = p;
    },
  });
  await pushWait;
  assert.equal(shownNotifications.length, 1);
  assert.equal(shownNotifications[0].title, 'Task Reminder: Pay Rent');
  assert.equal(shownNotifications[0].options.body, 'Due today at 09:00');
  assert.equal(shownNotifications[0].options.icon, '/icons/icon-192.png');
  assert.equal(shownNotifications[0].options.badge, '/icons/icon-192.png');
  assert.equal(shownNotifications[0].options.tag, 'planner-1');
  assert.equal(shownNotifications[0].options.data.actionUrl, '/planner?tab=tasks');

  // 2. Malformed JSON push falls back gracefully without crashing
  listeners.push({
    data: {
      json: () => {
        throw new SyntaxError('Unexpected token');
      },
      text: () => 'Plain fallback alert',
    },
    waitUntil: (p) => {
      pushWait = p;
    },
  });
  await pushWait;
  assert.equal(shownNotifications[1].title, 'NestWealth');
  assert.equal(shownNotifications[1].options.body, 'Plain fallback alert');
  assert.equal(shownNotifications[1].options.icon, '/icons/icon-192.png');
  assert.equal(shownNotifications[1].options.badge, '/icons/icon-192.png');

  // 3. Missing payload fields use defaults & category fallback routes
  for (const [category, expectedRoute] of [
    ['planner', '/planner'],
    ['savings', '/goals'],
    ['budget', '/budgets'],
    ['transactions', '/transactions'],
  ]) {
    listeners.push({
      data: {
        json: () => ({ data: { type: category } }),
      },
      waitUntil: (p) => {
        pushWait = p;
      },
    });
    await pushWait;
    const latest = shownNotifications[shownNotifications.length - 1];
    assert.equal(latest.title, 'NestWealth');
    assert.equal(latest.options.body, 'You have a new update in NestWealth.');
    assert.equal(latest.options.data.actionUrl, expectedRoute);
  }

  // 4. External URLs in push payload are rejected in favor of safe same-origin route
  listeners.push({
    data: {
      json: () => ({
        title: 'Malicious Link Test',
        body: 'External URL should be ignored',
        data: { actionUrl: 'https://evil.example.com/steal', type: 'budget' },
      }),
    },
    waitUntil: (p) => {
      pushWait = p;
    },
  });
  await pushWait;
  assert.equal(shownNotifications[shownNotifications.length - 1].options.data.actionUrl, '/budgets');

  // 5. Notification click closes notification, focuses & navigates existing same-origin client
  let closed = false;
  let navigatedTo = null;
  let focused = false;
  matchedClients = [
    {
      url: 'https://nestwealth.app/',
      focused: false,
      navigate: async (url) => {
        navigatedTo = url;
        return {
          url,
          focus: async () => {
            focused = true;
          },
        };
      },
      focus: async () => {
        focused = true;
      },
    },
  ];

  let clickWait;
  listeners.notificationclick({
    notification: {
      data: { actionUrl: '/goals?highlight=1', type: 'savings' },
      close: () => {
        closed = true;
      },
    },
    waitUntil: (p) => {
      clickWait = p;
    },
  });
  await clickWait;
  assert.equal(closed, true);
  assert.equal(navigatedTo, 'https://nestwealth.app/goals?highlight=1');
  assert.equal(focused, true);
  assert.equal(openedWindows.length, 0);

  // 6. Notification click opens new window when no window client exists, rejecting external URLs
  matchedClients = [];
  listeners.notificationclick({
    notification: {
      data: { actionUrl: '//evil.example.com/phish', type: 'transactions' },
      close: () => {},
    },
    waitUntil: (p) => {
      clickWait = p;
    },
  });
  await clickWait;
  assert.deepEqual(openedWindows, ['https://nestwealth.app/transactions']);

  // 7. pushsubscriptionchange re-subscribes and notifies open clients
  const postedMessages = [];
  let resubscribeKey = null;
  mockGlobal.registration.pushManager = {
    subscribe: async ({ applicationServerKey }) => {
      resubscribeKey = applicationServerKey;
      return {
        toJSON: () => ({
          endpoint: 'https://fcm.googleapis.com/fcm/send/rotated-1',
          keys: { p256dh: 'R'.repeat(40), auth: 'A'.repeat(16) },
        }),
      };
    },
  };
  matchedClients = [
    {
      url: 'https://nestwealth.app/',
      postMessage: (msg) => postedMessages.push(msg),
    },
  ];

  let subChangeWait;
  listeners.pushsubscriptionchange({
    oldSubscription: { options: { applicationServerKey: new Uint8Array([9, 8, 7]) } },
    waitUntil: (p) => {
      subChangeWait = p;
    },
  });
  await subChangeWait;
  assert.deepEqual(Array.from(resubscribeKey), [9, 8, 7]);
  assert.equal(postedMessages.length, 1);
  assert.equal(postedMessages[0].type, 'PUSH_SUBSCRIPTION_CHANGED');
  assert.equal(
    postedMessages[0].subscription.endpoint,
    'https://fcm.googleapis.com/fcm/send/rotated-1'
  );

  // 8. registerSW handles document.readyState === 'complete' cleanly
  const registerSwSource = fs.readFileSync(
    path.join(frontendDir, 'src', 'utils', 'registerSW.js'),
    'utf8'
  );
  assert.match(registerSwSource, /document\.readyState === 'complete'/);
});

