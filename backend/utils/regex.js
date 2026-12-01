/**
 * Escape special regular expression characters in user-supplied search/filter strings
 * to prevent ReDoS and malformed regex errors.
 * @param {string} value
 * @returns {string}
 */
const escapeRegex = (value = '') => {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

module.exports = { escapeRegex };
