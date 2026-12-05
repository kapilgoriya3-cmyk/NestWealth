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

  const register = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        registration.update().catch(() => {});
        // Trigger clean check for updates when connectivity resumes
        window.addEventListener('online', () => {
          registration.update().catch(() => {});
        });
      })
      .catch((err) => {
        console.warn('Service worker registration skipped:', err.message);
      });
  };

  if (document.readyState === 'complete') {
    register();
  } else {
    window.addEventListener('load', register, { once: true });
  }
};

