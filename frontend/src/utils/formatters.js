const CURRENCY_CONFIG = {
  INR: { symbol: '₹', locale: 'en-IN' },
  USD: { symbol: '$', locale: 'en-US' },
  EUR: { symbol: '€', locale: 'de-DE' },
  GBP: { symbol: '£', locale: 'en-GB' },
};

export const getCurrencySymbol = (currency = 'INR') => {
  return (CURRENCY_CONFIG[currency] || CURRENCY_CONFIG.INR).symbol;
};

export const formatCurrency = (value, currency = 'INR') => {
  const cfg = CURRENCY_CONFIG[currency] || CURRENCY_CONFIG.INR;
  if (value === undefined || value === null || Number.isNaN(Number(value))) {
    return `${cfg.symbol} 0`;
  }
  const num = Number(value);
  const sign = num < 0 ? '-' : '';
  return `${sign}${cfg.symbol} ${Math.abs(num).toLocaleString(cfg.locale)}`;
};

export const formatINR = (value) => formatCurrency(value, 'INR');

export const formatDate = (dateString) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const getCategoryIconClass = (category) => {
  const cat = (category || '').toLowerCase();
  if (cat.includes('food') || cat.includes('dining')) return 'cat-food';
  if (cat.includes('transport') || cat.includes('travel')) return 'cat-transport';
  if (cat.includes('rent') || cat.includes('housing')) return 'cat-rent';
  if (cat.includes('utilit')) return 'cat-utilities';
  if (cat.includes('entertain') || cat.includes('movie')) return 'cat-entertainment';
  if (cat.includes('job') || cat.includes('salary')) return 'cat-salary';
  if (cat.includes('freelance') || cat.includes('online')) return 'cat-freelance';
  if (cat.includes('scholarship') || cat.includes('educat')) return 'cat-scholarship';
  if (cat.includes('invest')) return 'cat-investment';
  return 'cat-others';
};
