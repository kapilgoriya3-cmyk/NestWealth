const express = require('express');
const router = express.Router();
const {
  getNotifications,
  getUnreadCount,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  getVapidPublicKey,
  subscribePush,
  unsubscribePush,
  getPushStatus,
  sendTestPush,
} = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.get('/', getNotifications);
router.get('/unread-count', getUnreadCount);
router.get('/push/vapid-public-key', getVapidPublicKey);
router.post('/push/subscribe', subscribePush);
router.delete('/push/unsubscribe', unsubscribePush);
router.get('/push/status', getPushStatus);
router.post('/push/test', sendTestPush);
router.patch('/read-all', markAllAsRead);
router.patch('/:id/read', markAsRead);
router.delete('/:id', deleteNotification);

module.exports = router;
