import {
  CalendarDays,
  Target,
  PieChart,
  Receipt,
  Bell,
} from 'lucide-react';

export const NOTIFICATION_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'unread', label: 'Unread' },
  { id: 'planner', label: 'Planner' },
  { id: 'savings', label: 'Savings' },
  { id: 'budget', label: 'Budget' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'system', label: 'System' },
];

const CATEGORY_META = {
  planner: {
    label: 'Planner',
    Icon: CalendarDays,
    color: '#4389E8',
    bg: '#EDF4FF',
    defaultRoute: '/planner',
  },
  savings: {
    label: 'Savings',
    Icon: Target,
    color: '#0AA779',
    bg: '#E4F8F1',
    defaultRoute: '/goals',
  },
  budget: {
    label: 'Budget',
    Icon: PieChart,
    color: '#D97706',
    bg: '#FFF4DF',
    defaultRoute: '/budgets',
  },
  transactions: {
    label: 'Transactions',
    Icon: Receipt,
    color: '#8B68EB',
    bg: '#F2EFFF',
    defaultRoute: '/transactions',
  },
  system: {
    label: 'System',
    Icon: Bell,
    color: '#102A3D',
    bg: '#E2E8F0',
    defaultRoute: '/',
  },
};

export const getCategoryMeta = (type) => {
  const key = String(type || 'system').toLowerCase();
  return CATEGORY_META[key] || CATEGORY_META.system;
};

export const resolveNotificationTarget = (notification) => {
  const raw = typeof notification?.actionUrl === 'string' ? notification.actionUrl.trim() : '';
  if (raw && raw.startsWith('/') && !raw.startsWith('//')) {
    return raw;
  }
  return getCategoryMeta(notification?.type).defaultRoute;
};

export const formatRelativeTimestamp = (dateInput) => {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';

  const diffSeconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSeconds < 60) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const formatExactTimestamp = (dateInput) => {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};
