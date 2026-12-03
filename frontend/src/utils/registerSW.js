/**
 * Register the NestWealth PWA Service Worker strictly in production builds
 * so Vite development mode and Hot Module Replacement (HMR) are never affected.
 */
export const registerServiceWorker = () => {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  if (import.meta.env.DEV) {
    // Ensure any previously previewed worker is unregistered during local Vite dev/HMR
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((reg) => reg.unregister());
    }).catch(() => {});
    return;
  }

  if (!import.meta.env.PROD) {
    return;
  }

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        // Trigger clean check for updates when connectivity or tab focus resumes
        window.addEventListener('online', () => {
          registration.update().catch(() => {});
        });
      })
      .catch((err) => {
        console.warn('Service worker registration skipped:', err.message);
      });
  });
};

