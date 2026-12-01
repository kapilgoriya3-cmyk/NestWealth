import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  authAPI,
  getStoredToken,
  getStoredUser,
  clearStoredAuth,
} from '../services/api';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const persistAuth = (token, user, rememberMe = true) => {
  clearStoredAuth();
  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem('nestwealth_token', token);
  storage.setItem('nestwealth_user', JSON.stringify(user));
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => getStoredUser());
  const [token, setToken] = useState(() => getStoredToken());
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const refreshUser = useCallback(async () => {
    const storedToken = getStoredToken();
    if (!storedToken) {
      setUser(null);
      setToken(null);
      setLoading(false);
      return;
    }

    try {
      const res = await authAPI.getMe();
      if (res.data && res.data.user) {
        setUser(res.data.user);
        const targetStorage = localStorage.getItem('nestwealth_token')
          ? localStorage
          : sessionStorage;
        targetStorage.setItem('nestwealth_user', JSON.stringify(res.data.user));
      }
    } catch (err) {
      console.warn('Session verification failed:', err.message);
      clearStoredAuth();
      setUser(null);
      setToken(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();

    const handleUnauthorized = () => {
      clearStoredAuth();
      setUser(null);
      setToken(null);
    };

    window.addEventListener('nestwealth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('nestwealth:unauthorized', handleUnauthorized);
    };
  }, [refreshUser]);

  const login = async (email, password, rememberMe = true) => {
    setAuthError(null);
    try {
      const res = await authAPI.login({ email, password, rememberMe });
      const { token: receivedToken, user: receivedUser } = res.data;

      setToken(receivedToken);
      setUser(receivedUser);
      persistAuth(receivedToken, receivedUser, rememberMe);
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

      setToken(receivedToken);
      setUser(receivedUser);
      persistAuth(receivedToken, receivedUser, true);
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

      setToken(receivedToken);
      setUser(receivedUser);
      persistAuth(receivedToken, receivedUser, rememberMe);
      return { success: true, user: receivedUser };
    } catch (err) {
      const msg = err.response?.data?.message || 'Google Sign-In failed. Please try again.';
      setAuthError(msg);
      return { success: false, message: msg };
    }
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    clearStoredAuth();
  };

  const updateUserProfile = (updatedFields) => {
    setUser((prev) => {
      const updated = { ...prev, ...updatedFields };
      const targetStorage = localStorage.getItem('nestwealth_token')
        ? localStorage
        : sessionStorage;
      targetStorage.setItem('nestwealth_user', JSON.stringify(updated));
      return updated;
    });
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        currency: user?.currency || 'INR',
        isAuthenticated: !!user && !!token,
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
