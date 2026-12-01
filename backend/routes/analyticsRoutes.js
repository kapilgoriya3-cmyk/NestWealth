const express = require('express');
const router = express.Router();
const {
  getAnalyticsOverview,
  getNetWorthAnalytics,
  getAssetAllocation,
} = require('../controllers/analyticsController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.get('/overview', getAnalyticsOverview);
router.get('/net-worth', getNetWorthAnalytics);
router.get('/asset-allocation', getAssetAllocation);

module.exports = router;
