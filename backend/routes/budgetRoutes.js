const express = require('express');
const router = express.Router();
const {
  getBudgets,
  createOrUpdateBudget,
  deleteBudget,
} = require('../controllers/budgetController');
const { protect } = require('../middleware/auth');

router.use(protect);

router.route('/')
  .get(getBudgets)
  .post(createOrUpdateBudget);

router.delete('/:id', deleteBudget);

module.exports = router;
