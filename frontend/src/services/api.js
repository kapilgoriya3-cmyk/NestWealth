import axios from 'axios';

const API_BASE_URL = import.meta.env?.VITE_API_URL || 'http://localhost:5000/api';

export const getStoredToken = () =>
  localStorage.getItem('nestwealth_token') || sessionStorage.getItem('nestwealth_token');

export const getStoredUser = () => {
  try {
    const raw =
      localStorage.getItem('nestwealth_user') || sessionStorage.getItem('nestwealth_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const clearStoredAuth = () => {
  localStorage.removeItem('nestwealth_token');
  localStorage.removeItem('nestwealth_user');
  sessionStorage.removeItem('nestwealth_token');
  sessionStorage.removeItem('nestwealth_user');
};

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 25000,
});

// Request interceptor to attach JWT token
apiClient.interceptors.request.use(
  (config) => {
    const token = getStoredToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        clearStoredAuth();
        window.dispatchEvent(new CustomEvent('nestwealth:unauthorized'));
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: (data) => apiClient.post('/auth/login', data),
  register: (data) => apiClient.post('/auth/register', data),
  googleLogin: (data) => apiClient.post('/auth/google', data),
  getMe: () => apiClient.get('/auth/me'),
  forgotPassword: (email) => apiClient.post('/auth/forgot-password', { email }),
  resetPassword: (data) => apiClient.post('/auth/reset-password', data),
};

export const dashboardAPI = {
  getSummary: () => apiClient.get('/dashboard/summary'),
  getRecentTransactions: () => apiClient.get('/dashboard/recent-transactions'),
};

export const transactionsAPI = {
  getAll: (params) => apiClient.get('/transactions', { params }),
  exportCsv: (params) => apiClient.get('/transactions/export', { params, responseType: 'blob' }),
  getCategories: () => apiClient.get('/transactions/categories'),
  create: (data) => apiClient.post('/transactions', data),
  update: (id, data) => apiClient.put(`/transactions/${id}`, data),
  delete: (id) => apiClient.delete(`/transactions/${id}`),
};

export const habitsAPI = {
  getAll: () => apiClient.get('/habits'),
  create: (data) => apiClient.post('/habits', data),
  update: (id, data) => apiClient.put(`/habits/${id}`, data),
  toggleStatus: (id) => apiClient.patch(`/habits/${id}/toggle`),
  delete: (id) => apiClient.delete(`/habits/${id}`),
};

export const goalsAPI = {
  getAll: () => apiClient.get('/goals'),
  create: (data) => apiClient.post('/goals', data),
  update: (id, data) => apiClient.put(`/goals/${id}`, data),
  addMoney: (id, amount, recordTransaction = false) =>
    apiClient.patch(`/goals/${id}/add-money`, { amount, recordTransaction }),
  delete: (id) => apiClient.delete(`/goals/${id}`),
};

export const budgetsAPI = {
  getAll: (params) => apiClient.get('/budgets', { params }),
  save: (data) => apiClient.post('/budgets', data),
  delete: (id) => apiClient.delete(`/budgets/${id}`),
};

export const analyticsAPI = {
  getOverview: (params) => apiClient.get('/analytics/overview', { params }),
  getNetWorth: (params) => apiClient.get('/analytics/net-worth', { params }),
  getAssetAllocation: (params) => apiClient.get('/analytics/asset-allocation', { params }),
};

export const adminAPI = {
  getUsers: (params) => apiClient.get('/admin/users', { params }),
  getAnalytics: () => apiClient.get('/admin/analytics'),
  updateStatus: (id, status) => apiClient.put(`/admin/users/${id}/status`, { status }),
  updateRole: (id, role) => apiClient.put(`/admin/users/${id}/role`, { role }),
  deleteUser: (id) => apiClient.delete(`/admin/users/${id}`),
};

export const feedbackAPI = {
  create: (data) => apiClient.post('/feedback', data),
  getMine: () => apiClient.get('/feedback/mine'),
  getAll: () => apiClient.get('/feedback'),
  updateStatus: (id, status) => apiClient.put(`/feedback/${id}/status`, { status }),
};

export const settingsAPI = {
  updateProfile: (data) => apiClient.put('/settings/profile', data),
  updatePreferences: (data) => apiClient.put('/settings/preferences', data),
  changePassword: (data) => apiClient.put('/settings/password', data),
  deleteAccount: (payload) => apiClient.post('/settings/account/delete', payload),
};

export const plannerAPI = {
  getOverview: (params) => apiClient.get('/planner/overview', { params }),
  getTasks: (params) => apiClient.get('/planner/tasks', { params }),
  createTask: (data) => apiClient.post('/planner/tasks', data),
  updateTask: (id, data) => apiClient.put(`/planner/tasks/${id}`, data),
  updateTaskStatus: (id, status) => apiClient.patch(`/planner/tasks/${id}/status`, { status }),
  rescheduleTask: (id, data) => apiClient.patch(`/planner/tasks/${id}/reschedule`, data),
  deleteTask: (id) => apiClient.delete(`/planner/tasks/${id}`),
  getGoals: () => apiClient.get('/planner/goals'),
  generatePlan: (data) => apiClient.post('/planner/goals/generate-plan', data),
  createGoal: (data) => apiClient.post('/planner/goals', data),
  updateGoal: (id, data) => apiClient.put(`/planner/goals/${id}`, data),
  deleteGoal: (id) => apiClient.delete(`/planner/goals/${id}`),
  createMilestone: (goalId, data) => apiClient.post(`/planner/goals/${goalId}/milestones`, data),
  updateMilestone: (id, data) => apiClient.put(`/planner/milestones/${id}`, data),
  deleteMilestone: (id) => apiClient.delete(`/planner/milestones/${id}`),
};

export const notificationsAPI = {
  getAll: (params) => apiClient.get('/notifications', { params }),
  getUnreadCount: () => apiClient.get('/notifications/unread-count'),
  markAsRead: (id) => apiClient.patch(`/notifications/${id}/read`),
  markAllAsRead: () => apiClient.patch('/notifications/read-all'),
  delete: (id) => apiClient.delete(`/notifications/${id}`),
  getVapidPublicKey: () => apiClient.get('/notifications/push/vapid-public-key'),
  subscribePush: (data) => apiClient.post('/notifications/push/subscribe', data),
  unsubscribePush: (endpoint) =>
    apiClient.delete('/notifications/push/unsubscribe', { data: { endpoint } }),
  getPushStatus: () => apiClient.get('/notifications/push/status'),
  sendTestPush: (data = {}) => apiClient.post('/notifications/push/test', data),
};

export default apiClient;
