const Transaction = require('../models/Transaction');
const { escapeRegex } = require('../utils/regex');
const {
  dispatchUserNotification,
  formatNotificationCurrency,
  loadUserForNotification,
} = require('../services/notificationDispatcher');
const { evaluateBudgetAlerts } = require('../services/budgetAlertService');

const buildTransactionQuery = (userId, { type, category, startDate, endDate, search }) => {
  const query = { user: userId };

  if (type && type !== 'all') {
    if (['income', 'expense'].includes(type.toLowerCase())) {
      query.type = type.toLowerCase();
    }
  }

  if (category && category !== 'all' && category !== 'All Categories') {
    query.category = { $regex: new RegExp(`^${escapeRegex(category.trim())}$`, 'i') };
  }

  if (startDate || endDate) {
    query.date = {};
    if (startDate) {
      const start = new Date(startDate);
      if (!Number.isNaN(start.getTime())) query.date.$gte = start;
    }
    if (endDate) {
      const end = new Date(endDate);
      if (!Number.isNaN(end.getTime())) {
        end.setHours(23, 59, 59, 999);
        query.date.$lte = end;
      }
    }
    if (Object.keys(query.date).length === 0) delete query.date;
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), 'i');
    query.$or = [
      { source: searchRegex },
      { category: searchRegex },
      { notes: searchRegex },
    ];
  }

  return query;
};

const csvCell = (value) => {
  const raw = String(value ?? '');
  // Guard against CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
};

// @desc    Get all transactions for current user with filtering, searching, & optional pagination
// @route   GET /api/transactions
// @access  Private
exports.getTransactions = async (req, res, next) => {
  try {
    const { page, limit } = req.query;
    const query = buildTransactionQuery(req.user.id, req.query);

    const parsedLimit = limit ? Math.min(200, Math.max(1, parseInt(limit, 10) || 20)) : null;
    const parsedPage = page ? Math.max(1, parseInt(page, 10) || 1) : 1;

    let txQuery = Transaction.find(query).sort({ date: -1, createdAt: -1 });
    if (parsedLimit) {
      txQuery = txQuery.skip((parsedPage - 1) * parsedLimit).limit(parsedLimit);
    }

    const [transactions, totalCount] = await Promise.all([
      txQuery,
      parsedLimit ? Transaction.countDocuments(query) : Promise.resolve(null),
    ]);

    const response = {
      success: true,
      count: transactions.length,
      data: transactions,
    };

    if (parsedLimit) {
      response.pagination = {
        total: totalCount,
        page: parsedPage,
        limit: parsedLimit,
        totalPages: Math.max(1, Math.ceil(totalCount / parsedLimit)),
      };
    }

    res.status(200).json(response);
  } catch (error) {
    next(error);
  }
};

// @desc    Export filtered transactions as CSV
// @route   GET /api/transactions/export
// @access  Private
exports.exportTransactionsCsv = async (req, res, next) => {
  try {
    const query = buildTransactionQuery(req.user.id, req.query);
    const transactions = await Transaction.find(query).sort({ date: -1, createdAt: -1 });

    const header = ['Date', 'Type', 'Source', 'Category', 'Amount', 'Notes'].join(',');
    const rows = transactions.map((tx) =>
      [
        csvCell(tx.date ? new Date(tx.date).toISOString().split('T')[0] : ''),
        csvCell(tx.type),
        csvCell(tx.source),
        csvCell(tx.category),
        csvCell(tx.amount),
        csvCell(tx.notes || ''),
      ].join(',')
    );

    const csv = [header, ...rows].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nestwealth-transactions.csv"');
    res.status(200).send(csv);
  } catch (error) {
    next(error);
  }
};

// @desc    Get distinct transaction categories for current user
// @route   GET /api/transactions/categories
// @access  Private
exports.getTransactionCategories = async (req, res, next) => {
  try {
    const userCategories = await Transaction.distinct('category', { user: req.user.id });

    const standardCategories = [
      'Job',
      'Food & Dining',
      'Transport',
      'Rent',
      'Utilities',
      'Entertainment',
      'Education',
      'Online Work',
      'Investment',
      'Healthcare',
      'Shopping',
      'Savings',
      'Others',
    ];

    const combined = Array.from(new Set([...userCategories.filter(Boolean), ...standardCategories]));

    res.status(200).json({
      success: true,
      count: combined.length,
      data: combined,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Create a new transaction
// @route   POST /api/transactions
// @access  Private
exports.createTransaction = async (req, res, next) => {
  try {
    const { type, source, category, amount, date, notes } = req.body;

    if (!type || !source || !category || amount === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Please provide type, source/title, category, and a valid amount.',
      });
    }

    const normalizedType = String(type).toLowerCase();
    if (!['income', 'expense'].includes(normalizedType)) {
      return res.status(400).json({
        success: false,
        message: 'Transaction type must be either income or expense.',
      });
    }

    const parsedAmount = parseFloat(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({
        success: false,
        message: 'Amount must be a positive number.',
      });
    }

    const parsedDate = date ? new Date(date) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid date.',
      });
    }

    const transaction = await Transaction.create({
      user: req.user.id,
      type: normalizedType,
      source: source.trim(),
      category: category.trim(),
      amount: parsedAmount,
      date: parsedDate,
      notes: notes ? notes.trim() : '',
    });

    try {
      const preloadedUser = await loadUserForNotification(req.user.id);
      const formattedAmount = formatNotificationCurrency(
        transaction.amount,
        preloadedUser?.currency || 'INR'
      );
      const isIncome = normalizedType === 'income';
      const title = isIncome
        ? `Income Recorded: ${transaction.source}`
        : `Expense Recorded: ${transaction.source}`;
      const message = isIncome
        ? `Added ${formattedAmount} to ${transaction.category} income.`
        : `Spent ${formattedAmount} in ${transaction.category}.`;

      await dispatchUserNotification({
        userId: req.user.id,
        title,
        message,
        type: 'transactions',
        actionUrl: '/transactions',
        sourceType: 'transaction',
        sourceId: transaction._id,
        dedupeKey: `transaction:${transaction._id}:created`,
        preferenceKey: 'pushTransactions',
        preloadedUser,
      });

      if (normalizedType === 'expense') {
        await evaluateBudgetAlerts({
          userId: req.user.id,
          category: transaction.category,
          date: transaction.date,
          preloadedUser,
        });
      }
    } catch (notifyErr) {
      console.warn('Transaction notification warning:', notifyErr.message);
    }

    res.status(201).json({
      success: true,
      data: transaction,
      message: `${normalizedType === 'income' ? 'Income' : 'Expense'} recorded successfully.`,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Update a transaction
// @route   PUT /api/transactions/:id
// @access  Private
exports.updateTransaction = async (req, res, next) => {
  try {
    const transaction = await Transaction.findById(req.params.id);

    if (!transaction) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    if (transaction.user.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to modify this transaction.',
      });
    }

    const prevType = transaction.type;
    const prevCategory = transaction.category;
    const prevAmount = transaction.amount;
    const prevDateTime = transaction.date ? new Date(transaction.date).getTime() : 0;

    const { type, source, category, amount, date, notes } = req.body;

    if (type) {
      const normalizedType = String(type).toLowerCase();
      if (!['income', 'expense'].includes(normalizedType)) {
        return res.status(400).json({
          success: false,
          message: 'Transaction type must be either income or expense.',
        });
      }
      transaction.type = normalizedType;
    }
    if (source) transaction.source = source.trim();
    if (category) transaction.category = category.trim();
    if (amount !== undefined) {
      const parsed = parseFloat(amount);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return res.status(400).json({ success: false, message: 'Amount must be a positive number.' });
      }
      transaction.amount = parsed;
    }
    if (date) {
      const parsedDate = new Date(date);
      if (Number.isNaN(parsedDate.getTime())) {
        return res.status(400).json({ success: false, message: 'Please provide a valid date.' });
      }
      transaction.date = parsedDate;
    }
    if (notes !== undefined) transaction.notes = notes.trim();

    await transaction.save();

    const nextDateTime = transaction.date ? new Date(transaction.date).getTime() : 0;
    const expenseRelevantChange =
      transaction.type === 'expense' &&
      (prevType !== transaction.type ||
        String(prevCategory || '').trim().toLowerCase() !==
          String(transaction.category || '').trim().toLowerCase() ||
        prevAmount !== transaction.amount ||
        prevDateTime !== nextDateTime);

    if (expenseRelevantChange) {
      try {
        await evaluateBudgetAlerts({
          userId: req.user.id,
          category: transaction.category,
          date: transaction.date,
        });
      } catch (notifyErr) {
        console.warn('Transaction update budget alert warning:', notifyErr.message);
      }
    }

    res.status(200).json({
      success: true,
      data: transaction,
      message: 'Transaction updated successfully.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Delete a transaction
// @route   DELETE /api/transactions/:id
// @access  Private
exports.deleteTransaction = async (req, res, next) => {
  try {
    const transaction = await Transaction.findById(req.params.id);

    if (!transaction) {
      return res.status(404).json({ success: false, message: 'Transaction not found.' });
    }

    if (transaction.user.toString() !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this transaction.',
      });
    }

    await transaction.deleteOne();

    res.status(200).json({
      success: true,
      message: 'Transaction deleted successfully.',
      data: {},
    });
  } catch (error) {
    next(error);
  }
};
