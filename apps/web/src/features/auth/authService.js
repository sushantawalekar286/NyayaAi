import api from '../../services/api';

/**
 * NyayaAI Frontend Authentication Service
 * Communicates with Node.js Express Backend (/api/v1/auth)
 */

export const authService = {
  /**
   * Register a new user (Citizen, Law Student, Lawyer)
   */
  register: async (userData) => {
    const response = await api.post('/auth/register', userData);
    return response.data;
  },

  /**
   * Log in with email and password
   */
  login: async (email, password) => {
    const response = await api.post('/auth/login', { email, password });
    return response.data;
  },

  /**
   * Refresh access token using secure HTTP-only cookie
   */
  refreshToken: async () => {
    const response = await api.post('/auth/refresh');
    return response.data;
  },

  /**
   * Log out active session and clear HTTP-only cookie
   */
  logout: async () => {
    try {
      const response = await api.post('/auth/logout');
      return response.data;
    } catch (err) {
      // Even if network fails, proceed with client-side cleanup
      return { success: true };
    }
  },

  /**
   * Log out from all active sessions
   */
  logoutAll: async () => {
    const response = await api.post('/auth/logout-all');
    return response.data;
  },

  /**
   * Fetch current authenticated user profile
   */
  getCurrentUser: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },

  /**
   * Request password reset instructions
   */
  forgotPassword: async (email) => {
    const response = await api.post('/auth/forgot-password', { email });
    return response.data;
  },

  /**
   * Reset password using single-use security token
   */
  resetPassword: async ({ token, password, confirmPassword }) => {
    const response = await api.post('/auth/reset-password', {
      token,
      password,
      confirmPassword,
    });
    return response.data;
  },

  /**
   * Fetch user profile from /users/me
   */
  getProfile: async () => {
    const response = await api.get('/users/me');
    return response.data;
  },

  /**
   * Update permitted user profile fields
   */
  updateProfile: async (profileData) => {
    const response = await api.patch('/users/me', profileData);
    return response.data;
  },

  /**
   * Admin: List users with search and filter
   */
  adminListUsers: async (params = {}) => {
    const response = await api.get('/admin/users', { params });
    return response.data;
  },

  /**
   * Admin: Update user account active/suspended status
   */
  adminUpdateUserStatus: async (userId, isActive) => {
    const response = await api.patch(`/admin/users/${userId}/status`, { isActive });
    return response.data;
  },

  /**
   * Admin: Update user role
   */
  adminUpdateUserRole: async (userId, role) => {
    const response = await api.patch(`/admin/users/${userId}/role`, { role });
    return response.data;
  },
};

export default authService;
