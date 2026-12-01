const express = require('express');
const router = express.Router();
const {
  getTransactions,
  exportTransactionsCsv,
  getTransactionCategories,
  createTransaction,
  updateTransaction,
  deleteTransaction,
} = require('../controllers/transactionController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.get('/categories', getTransactionCategories);
router.get('/export', exportTransactionsCsv);

router.route('/')
  .get(getTransactions)
  .post(createTransaction);

router.route('/:id')
  .put(updateTransaction)
  .delete(deleteTransaction);

module.exports = router;
