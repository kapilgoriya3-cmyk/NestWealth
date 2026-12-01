const jwt = require('jsonwebtoken');

let warnedMissingSecret = false;

/**
 * Resolve JWT secret. Fails fast in production if JWT_SECRET is not configured.
 */
const getJwtSecret = () => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) {
    return process.env.JWT_SECRET;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable must be set in production.');
  }

  if (!warnedMissingSecret) {
    console.warn('⚠️ JWT_SECRET is not set; using development-only fallback secret.');
    warnedMissingSecret = true;
  }

  return 'nestwealth_dev_only_secret_key';
};

/**
 * Generate a signed JWT for the given user ID.
 * @param {string} id
 * @param {boolean} rememberMe
 */
const generateToken = (id, rememberMe = true) => {
  return jwt.sign({ id }, getJwtSecret(), {
    expiresIn: rememberMe ? '30d' : '1d',
  });
};

const verifyToken = (token) => {
  return jwt.verify(token, getJwtSecret());
};

module.exports = {
  getJwtSecret,
  generateToken,
  verifyToken,
};
