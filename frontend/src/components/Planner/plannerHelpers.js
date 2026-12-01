export const PLANNER_CATEGORIES = ['Personal', 'Learning', 'Health', 'Finance', 'Work', 'Other'];
export const PLANNER_PRIORITIES = ['Low', 'Medium', 'High'];
export const GOAL_STATUSES = ['Not Started', 'In Progress', 'Completed', 'Paused'];
export const TASK_STATUSES = ['Pending', 'Completed', 'Skipped'];

export const getBrowserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export const getLocalDateKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const shiftDateKey = (dateKey, deltaDays) => {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
};

export const PRIORITY_STYLES = {
  High: { bg: '#FEE2E2', color: '#DC2626', border: '#FCA5A5' },
  Medium: { bg: '#FEF3C7', color: '#D97706', border: '#FDE68A' },
  Low: { bg: '#E0F2FE', color: '#0284C7', border: '#BAE6FD' },
};

export const CATEGORY_COLORS = {
  Personal: { bg: '#F3E8FF', color: '#7E22CE' },
  Learning: { bg: '#DBEAFE', color: '#1D4ED8' },
  Health: { bg: '#DCFCE7', color: '#15803D' },
  Finance: { bg: '#E4F8F1', color: '#0AA779' },
  Work: { bg: '#FEF3C7', color: '#B45309' },
  Other: { bg: '#F1F5F9', color: '#475569' },
};
