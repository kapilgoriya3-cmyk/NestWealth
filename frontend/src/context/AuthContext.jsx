import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import {
  authAPI,
  notificationsAPI,
  getStoredToken,
  getStoredUser,
  clearStoredAuth,
} from '../services/api';
import {
  resolveSessionRefreshFailure,
  shouldPersistSessionLocally,
} from '../utils/authSession';
import { syncExistingPushSubscription } from '../utils/pushNotifications';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const getActiveTokenStorage = () => {
  if (localStorage.getItem('nestwealth_token')) return localStorage;
  if (sessionStorage.getItem('nestwealth_token')) return sessionStorage;
  return null;
};

const syncStoredUser = (user) => {
  const targetStorage = getActiveTokenStorage();
  if (targetStorage) {
    targetStorage.setItem('nestwealth_user', JSON.stringify(user));
  }
};

const persistAuth = (token, user, rememberMe = true) => {
  clearStoredAuth();
  const storage = shouldPersistSessionLocally(rememberMe) ? localStorage : sessionStorage;
  storage.setItem('nestwealth_token', token);
  storage.setItem('nestwealth_user', JSON.stringify(user));
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => getStoredUser());
  const [token, setToken] = useState(() => getStoredToken());
  const [sessionValidated, setSessionValidated] = useState(false);
  const [offlineAuthPending, setOfflineAuthPending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const authEpochRef = useRef(0);
  const latestRefreshIdRef = useRef(0);
  const sessionValidatedRef = useRef(false);
  const onlineRetryTimerRef = useRef(null);

  const clearOnlineRetryTimer = useCallback(() => {
    if (onlineRetryTimerRef.current) {
      window.clearTimeout(onlineRetryTimerRef.current);
      onlineRetryTimerRef.current = null;
    }
  }, []);

  const applyAuthenticatedSession = useCallback(
    (receivedToken, receivedUser, rememberMe = true) => {
      clearOnlineRetryTimer();
      authEpochRef.current += 1;
      sessionValidatedRef.current = true;
      setToken(receivedToken);
      setUser(receivedUser);
      setSessionValidated(true);
      setOfflineAuthPending(false);
      setLoading(false);
      persistAuth(receivedToken, receivedUser, rememberMe);
      void syncExistingPushSubscription(notificationsAPI);
    },
    [clearOnlineRetryTimer]
  );

  const refreshUser = useCallback(async () => {
    const epoch = authEpochRef.current;
    const refreshId = ++latestRefreshIdRef.current;
    const storedToken = getStoredToken();

    if (!storedToken) {
      if (epoch === authEpochRef.current && refreshId === latestRefreshIdRef.current) {
        sessionValidatedRef.current = false;
        setUser(null);
        setToken(null);
        setSessionValidated(false);
        setOfflineAuthPending(false);
        setLoading(false);
      }
      return { status: 'no_token' };
    }

    try {
      const res = await authAPI.getMe();
      if (epoch !== authEpochRef.current || refreshId !== latestRefreshIdRef.current) {
        return { status: 'stale' };
      }

      if (!res.data?.user) {
        throw new Error('Invalid session verification response');
      }

      sessionValidatedRef.current = true;
      setUser(res.data.user);
      setToken(storedToken);
      setSessionValidated(true);
      setOfflineAuthPending(false);
      syncStoredUser(res.data.user);
      void syncExistingPushSubscription(notificationsAPI);
      return { status: 'validated' };
    } catch (err) {
      if (epoch !== authEpochRef.current || refreshId !== latestRefreshIdRef.current) {
        return { status: 'stale' };
      }

      console.warn('Session verification failed:', err.message);
      const outcome = resolveSessionRefreshFailure(err);
      if (outcome.shouldClearStoredAuth) {
        clearStoredAuth();
        sessionValidatedRef.current = false;
        setUser(null);
        setToken(null);
        setSessionValidated(false);
        setOfflineAuthPending(false);
        return { status: 'unauthorized' };
      }

      if (!sessionValidatedRef.current) {
        setSessionValidated(false);
        setOfflineAuthPending(true);
      }
      return { status: 'offline' };
    } finally {
      if (epoch === authEpochRef.current && refreshId === latestRefreshIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refreshUser();

    const handleUnauthorized = () => {
      clearOnlineRetryTimer();
      authEpochRef.current += 1;
      clearStoredAuth();
      sessionValidatedRef.current = false;
      setUser(null);
      setToken(null);
      setSessionValidated(false);
      setOfflineAuthPending(false);
      setLoading(false);
    };

    const handleOnline = async () => {
      if (sessionValidatedRef.current || !getStoredToken()) {
        return;
      }

      const result = await refreshUser();
      if (
        result?.status === 'offline' &&
        !sessionValidatedRef.current &&
        getStoredToken() &&
        navigator.onLine !== false
      ) {
        clearOnlineRetryTimer();
        onlineRetryTimerRef.current = window.setTimeout(() => {
          onlineRetryTimerRef.current = null;
          if (!sessionValidatedRef.current && getStoredToken() && navigator.onLine !== false) {
            refreshUser();
          }
        }, 1500);
      }
    };

    const handleSwMessage = (event) => {
      const data = event?.data;
      if (
        data?.type === 'PUSH_SUBSCRIPTION_CHANGED' &&
        data.subscription?.endpoint &&
        data.subscription?.keys &&
        getStoredToken()
      ) {
        notificationsAPI
          .subscribePush({
            endpoint: data.subscription.endpoint,
            keys: data.subscription.keys,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          })
          .catch(() => {});
      }
    };

    window.addEventListener('nestwealth:unauthorized', handleUnauthorized);
    window.addEventListener('online', handleOnline);
    const swContainer = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
    if (swContainer && typeof swContainer.addEventListener === 'function') {
      swContainer.addEventListener('message', handleSwMessage);
    }

    return () => {
      clearOnlineRetryTimer();
      window.removeEventListener('nestwealth:unauthorized', handleUnauthorized);
      window.removeEventListener('online', handleOnline);
      if (swContainer && typeof swContainer.removeEventListener === 'function') {
        swContainer.removeEventListener('message', handleSwMessage);
      }
    };
  }, [refreshUser, clearOnlineRetryTimer]);

  const login = async (email, password, rememberMe = true) => {
    setAuthError(null);
    try {
      const res = await authAPI.login({ email, password, rememberMe });
      const { token: receivedToken, user: receivedUser } = res.data;
      applyAuthenticatedSession(receivedToken, receivedUser, rememberMe);
      return { success: true, user: receivedUser };
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to sign in. Please check credentials.';
      setAuthError(msg);
      return { success: false, message: msg };
    }
  };

  const register = async (name, email, password, phone = '') => {
    setAuthError(null);
    try {
      const res = await authAPI.register({ name, email, password, phone });
      const { token: receivedToken, user: receivedUser } = res.data;
      applyAuthenticatedSession(receivedToken, receivedUser, true);
      return { success: true, user: receivedUser };
    } catch (err) {
      const msg = err.response?.data?.message || 'Registration failed. Please try again.';
      setAuthError(msg);
      return { success: false, message: msg };
    }
  };

  const googleLogin = async (credential, rememberMe = true) => {
    setAuthError(null);
    try {
      const res = await authAPI.googleLogin({ credential, rememberMe });
      const { token: receivedToken, user: receivedUser } = res.data;
      applyAuthenticatedSession(receivedToken, receivedUser, rememberMe);
      return { success: true, user: receivedUser };
    } catch (err) {
      const msg = err.response?.data?.message || 'Google Sign-In failed. Please try again.';
      setAuthError(msg);
      return { success: false, message: msg };
    }
  };

  const logout = () => {
    clearOnlineRetryTimer();
    authEpochRef.current += 1;
    sessionValidatedRef.current = false;
    setToken(null);
    setUser(null);
    setSessionValidated(false);
    setOfflineAuthPending(false);
    setLoading(false);
    clearStoredAuth();
  };

  const updateUserProfile = (updatedFields) => {
    setUser((prev) => {
      const updated = { ...prev, ...updatedFields };
      syncStoredUser(updated);
      return updated;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        currency: user?.currency || 'INR',
        isAuthenticated: !!user && !!token && sessionValidated,
        offlineAuthPending,
        isAdmin: user?.role === 'admin',
        loading,
        authError,
        login,
        register,
        googleLogin,
        logout,
        refreshUser,
        updateUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
