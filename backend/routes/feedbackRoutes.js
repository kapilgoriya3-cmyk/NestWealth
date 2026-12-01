const express = require('express');
const router = express.Router();
const {
  createFeedback,
  getMyFeedback,
  getAllFeedback,
  updateFeedbackStatus,
} = require('../controllers/feedbackController');
const { protect } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/admin');

router.use(protect);

router.post('/', createFeedback);
router.get('/mine', getMyFeedback);
router.get('/', requireAdmin, getAllFeedback);
router.put('/:id/status', requireAdmin, updateFeedbackStatus);

module.exports = router;
