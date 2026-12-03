/**
 * Sanitize a Mongoose User document for safe client responses.
 */
const sanitizeUser = (user) => {
  const rawPrefs =
    user.preferences && typeof user.preferences.toObject === 'function'
      ? user.preferences.toObject()
      : user.preferences || {};

  return {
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
    preferences: {
      ...rawPrefs,
      currency: rawPrefs.currency || user.currency || 'INR',
      emailNotifications: rawPrefs.emailNotifications ?? true,
      weeklyDigest: rawPrefs.weeklyDigest ?? true,
      budgetAlerts: rawPrefs.budgetAlerts ?? true,
      pushPlannerReminders: rawPrefs.pushPlannerReminders ?? true,
      pushSavingsGoals: rawPrefs.pushSavingsGoals ?? true,
      pushBudgetAlerts: rawPrefs.pushBudgetAlerts ?? true,
      pushTransactions: rawPrefs.pushTransactions ?? true,
    },
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

module.exports = { sanitizeUser };
