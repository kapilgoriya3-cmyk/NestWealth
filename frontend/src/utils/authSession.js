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

