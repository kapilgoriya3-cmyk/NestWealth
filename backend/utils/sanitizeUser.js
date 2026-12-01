/**
 * Sanitize a Mongoose User document for safe client responses.
 */
const sanitizeUser = (user) => ({
  id: user._id,
  _id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone || '',
  role: user.role,
  status: user.status,
  authProvider: user.authProvider || 'local',
  hasPassword: user.hasPassword !== false,
  currency: user.currency || 'INR',
  avatar: user.avatar || '',
  preferences: user.preferences || {
    currency: user.currency || 'INR',
    emailNotifications: true,
    weeklyDigest: true,
    budgetAlerts: true,
  },
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

module.exports = { sanitizeUser };
