const express = require('express');
const router = express.Router();
const {
  getAdminUsers,
  getAdminAnalytics,
  updateUserStatus,
  updateUserRole,
  deleteUser,
} = require('../controllers/adminController');
const { protect } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');

router.use(protect, requireAdmin);

router.get('/users', getAdminUsers);
router.get('/analytics', getAdminAnalytics);
router.put('/users/:id/status', updateUserStatus);
router.put('/users/:id/role', updateUserRole);
router.delete('/users/:id', deleteUser);

module.exports = router;
