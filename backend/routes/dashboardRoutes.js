const express = require('express');
const router = express.Router();
const {
  getDashboardSummary,
  getRecentTransactions,
} = require('../controllers/dashboardController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.get('/summary', getDashboardSummary);
router.get('/recent-transactions', getRecentTransactions);

module.exports = router;
