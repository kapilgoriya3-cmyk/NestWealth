const express = require('express');
const router = express.Router();
const {
  updateProfile,
  updatePreferences,
  changePassword,
  deleteAccount,
} = require('../controllers/settingsController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.put('/profile', updateProfile);
router.put('/preferences', updatePreferences);
router.put('/password', changePassword);
router.delete('/account', deleteAccount);
router.post('/account/delete', deleteAccount);

module.exports = router;
