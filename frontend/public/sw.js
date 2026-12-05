const CACHE_VERSION = 'nestwealth-pwa-v1';

const APP_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];

const STATIC_EXTENSIONS = /\.(js|css|png|jpg|jpeg|svg|webp|ico|woff2?|webmanifest)$/i;

const isApiOrAuthRequest = (request, url) => {
  if (request.headers.has('Authorization')) return true;
  if (url.origin !== self.location.origin) return true;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return true;
  return false;
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Security & freshness: NEVER cache API responses, cross-origin requests, or authenticated traffic.
  if (isApiOrAuthRequest(request, url)) {
    return;
  }

  // SPA navigation requests: Network-first so deployments never serve stale HTML shells,
  // falling back to cached app shell or branded offline.html when offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkRes) => {
          if (
            networkRes &&
            networkRes.ok &&
            networkRes.type === 'basic' &&
            (url.pathname === '/' || url.pathname === '/index.html')
          ) {
            const copy = networkRes.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put('/index.html', copy));
          }
          return networkRes;
        })
        .catch(async () => {
          const cachedShell = await caches.match('/index.html');
          if (cachedShell) return cachedShell;
          const offlinePage = await caches.match('/offline.html');
          if (offlinePage) return offlinePage;
          return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
        })
    );
    return;
  }

  // Vite content-hashed static bundles (/assets/*): Cache-first for instant offline loads.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((networkRes) => {
          if (networkRes && networkRes.ok && networkRes.type === 'basic') {
            const copy = networkRes.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return networkRes;
        });
      })
    );
    return;
  }

  // Other same-origin static files (icons, manifest, offline.html): Stale-while-revalidate.
  if (STATIC_EXTENSIONS.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((networkRes) => {
            if (networkRes && networkRes.ok && networkRes.type === 'basic') {
              const copy = networkRes.clone();
              caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
            }
            return networkRes;
          })
          .catch(() => cached);

        return cached || networkFetch;
      })
    );
  }
});

const DEFAULT_PUSH_ICON = '/icons/icon-192.png';
const DEFAULT_PUSH_BADGE = '/icons/icon-192.png';

const CATEGORY_DEFAULT_ROUTES = {
  planner: '/planner',
  savings: '/goals',
  budget: '/budgets',
  transactions: '/transactions',
  system: '/notifications',
};

const resolveSafeActionUrl = (rawActionUrl, categoryType = 'system') => {
  const categoryKey = String(categoryType || 'system').trim().toLowerCase();
  const fallback = CATEGORY_DEFAULT_ROUTES[categoryKey] || '/notifications';

  if (typeof rawActionUrl !== 'string') return fallback;
  const trimmed = rawActionUrl.trim();
  if (!trimmed || trimmed.startsWith('//')) return fallback;

  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin !== self.location.origin) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}` || fallback;
  } catch {
    return fallback;
  }
};

const resolveSafeAssetPath = (rawPath, fallback) => {
  if (typeof rawPath !== 'string') return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }
  return trimmed;
};

const parsePushPayload = (pushEvent) => {
  if (!pushEvent || !pushEvent.data) return {};

  try {
    const parsed = pushEvent.data.json();
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    try {
      if (typeof pushEvent.data.text === 'function') {
        const text = pushEvent.data.text();
        if (typeof text === 'string' && text.trim()) {
          return { body: text.trim() };
        }
      }
    } catch {
      // Ignore unreadable push text
    }
    return {};
  }
};

self.addEventListener('push', (event) => {
  const payload = parsePushPayload(event);
  const category = payload.data?.type || payload.type || 'system';
  const rawTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
  const rawBody =
    typeof payload.body === 'string'
      ? payload.body.trim()
      : typeof payload.message === 'string'
        ? payload.message.trim()
        : '';

  const title = rawTitle || 'NestWealth';
  const body = rawBody || 'You have a new update in NestWealth.';
  const icon = resolveSafeAssetPath(payload.icon, DEFAULT_PUSH_ICON);
  const badge = resolveSafeAssetPath(payload.badge, DEFAULT_PUSH_BADGE);
  const tag =
    typeof payload.tag === 'string' && payload.tag.trim()
      ? payload.tag.trim()
      : 'nestwealth-notification';
  const actionUrl = resolveSafeActionUrl(
    payload.data?.actionUrl ?? payload.actionUrl,
    category
  );

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge,
      tag,
      data: {
        actionUrl,
        type: String(category || 'system'),
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification?.data || {};
  const targetPath = resolveSafeActionUrl(data.actionUrl, data.type);
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      const sameOriginClient =
        windowClients.find((client) => {
          try {
            return new URL(client.url).origin === self.location.origin && client.focused;
          } catch {
            return false;
          }
        }) ||
        windowClients.find((client) => {
          try {
            return new URL(client.url).origin === self.location.origin;
          } catch {
            return false;
          }
        });

      if (sameOriginClient) {
        let activeClient = sameOriginClient;
        if (sameOriginClient.url !== targetUrl && typeof sameOriginClient.navigate === 'function') {
          try {
            const navigated = await sameOriginClient.navigate(targetUrl);
            if (navigated) activeClient = navigated;
          } catch {
            // Focus existing client even if navigation is blocked or unsupported
          }
        }
        if (typeof activeClient.focus === 'function') {
          return activeClient.focus();
        }
        return activeClient;
      }

      if (typeof self.clients.openWindow === 'function') {
        return self.clients.openWindow(targetUrl);
      }

      return null;
    })()
  );
});

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const applicationServerKey = event.oldSubscription?.options?.applicationServerKey;
        if (!applicationServerKey || !self.registration?.pushManager) {
          return;
        }

        const refreshedSubscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });

        const serialized =
          typeof refreshedSubscription?.toJSON === 'function'
            ? refreshedSubscription.toJSON()
            : refreshedSubscription;

        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });

        for (const client of windowClients) {
          if (typeof client.postMessage === 'function') {
            client.postMessage({
              type: 'PUSH_SUBSCRIPTION_CHANGED',
              subscription: serialized,
            });
          }
        }
      } catch {
        // Silent fallback: AuthContext re-syncs granted push subscriptions on next launch
      }
    })()
  );
});

