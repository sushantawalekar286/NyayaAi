import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { setAccessToken, clearAccessToken, getAccessToken } from '../../services/api';
import authService from './authService';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  /**
   * Rehydrate session silently on app start/reload using the HTTP-only cookie
   */
  const rehydrateSession = useCallback(async () => {
    try {
      setLoading(true);
      const res = await authService.refreshToken();
      if (res?.data?.accessToken && res?.data?.user) {
        setAccessToken(res.data.accessToken);
        setUser(res.data.user);
      }
    } catch (err) {
      // Cookie is missing or invalid; user is unauthenticated
      clearAccessToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    rehydrateSession();

    // Listen for custom token expiration event from Axios interceptor
    const handleAuthExpired = () => {
      clearAccessToken();
      setUser(null);
    };

    window.addEventListener('nyaya:auth:expired', handleAuthExpired);
    return () => window.removeEventListener('nyaya:auth:expired', handleAuthExpired);
  }, [rehydrateSession]);

  /**
   * Login user
   */
  const login = async (email, password) => {
    setError(null);
    const res = await authService.login(email, password);
    if (res?.data?.accessToken && res?.data?.user) {
      setAccessToken(res.data.accessToken);
      setUser(res.data.user);
      return res.data.user;
    }
    throw new Error(res?.message || 'Authentication failed');
  };

  /**
   * Register user
   */
  const register = async (userData) => {
    setError(null);
    const res = await authService.register(userData);
    if (res?.data?.accessToken && res?.data?.user) {
      setAccessToken(res.data.accessToken);
      setUser(res.data.user);
      return res.data.user;
    }
    throw new Error(res?.message || 'Registration failed');
  };

  /**
   * Logout user
   */
  const logout = async () => {
    try {
      await authService.logout();
    } finally {
      clearAccessToken();
      setUser(null);
    }
  };

  /**
   * Update profile
   */
  const updateProfile = async (profileData) => {
    const res = await authService.updateProfile(profileData);
    if (res?.data?.user) {
      setUser(res.data.user);
      return res.data.user;
    }
    return null;
  };

  const value = {
    user,
    accessToken: getAccessToken(),
    isAuthenticated: Boolean(user),
    loading,
    error,
    login,
    register,
    logout,
    updateProfile,
    rehydrateSession,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext;
