/**
 * Detect whether the app is running as an installed standalone PWA where
 * sessionStorage is ephemeral across app closes and OS process kills.
 */
export const isStandalonePWA = (win = typeof window !== 'undefined' ? window : undefined) => {
  if (!win) return false;
  const matchesStandalone =
    typeof win.matchMedia === 'function' &&
    win.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = Boolean(win.navigator && win.navigator.standalone === true);
  return matchesStandalone || iosStandalone;
};

/**
 * Determine whether auth credentials should be written to persistent localStorage.
 * Always persists locally when Remember Me is enabled or inside an installed PWA.
 */
export const shouldPersistSessionLocally = (
  rememberMe = true,
  win = typeof window !== 'undefined' ? window : undefined
) => Boolean(rememberMe) || isStandalonePWA(win);

/**
 * Distinguish explicit server authentication/authorization failures (401/403)
 * from offline or transient network/gateway errors so valid stored tokens are
 * preserved when connectivity is temporarily unavailable.
 */
export const isExplicitAuthFailure = (err) => {
  const status = err?.response?.status;
  return status === 401 || status === 403;
};

/**
 * Evaluate a stored-session validation failure and return the safe auth state transition.
 */
export const resolveSessionRefreshFailure = (err) => {
  if (isExplicitAuthFailure(err)) {
    return {
      shouldClearStoredAuth: true,
      sessionValidated: false,
      offlineAuthPending: false,
    };
  }

  return {
    shouldClearStoredAuth: false,
    sessionValidated: false,
    offlineAuthPending: true,
  };
};

