const Feedback = require('../models/Feedback');

// @desc    Submit feedback or support inquiry
// @route   POST /api/feedback
// @access  Private
exports.createFeedback = async (req, res, next) => {
  try {
    const { subject, message, type } = req.body;
    if (!subject || !subject.trim() || !message || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please provide both a subject and a message.',
      });
    }

    const allowedTypes = ['Feedback', 'Bug Report', 'Feature Request', 'Support'];
    const feedback = await Feedback.create({
      user: req.user.id,
      subject: subject.trim(),
      message: message.trim(),
      type: allowedTypes.includes(type) ? type : 'Feedback',
    });

    res.status(201).json({
      success: true,
      data: feedback,
      message: 'Thank you! Your feedback has been submitted.',
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Get current user's submitted feedback
// @route   GET /api/feedback/mine
// @access  Private
exports.getMyFeedback = async (req, res, next) => {
  try {
    const items = await Feedback.find({ user: req.user.id }).sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: items.length, data: items });
  } catch (error) {
    next(error);
  }
};

// @desc    Get all feedback tickets (Admin)
// @route   GET /api/feedback
// @access  Private/Admin
exports.getAllFeedback = async (req, res, next) => {
  try {
    const items = await Feedback.find()
      .populate('user', 'name email')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, count: items.length, data: items });
  } catch (error) {
    next(error);
  }
};

// @desc    Update feedback ticket status (Admin)
// @route   PUT /api/feedback/:id/status
// @access  Private/Admin
exports.updateFeedbackStatus = async (req, res, next) => {
  try {
    const { status } = req.body;
    if (!['Open', 'Reviewed', 'Resolved'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid status value.' });
    }

    const item = await Feedback.findById(req.params.id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Feedback item not found.' });
    }

    item.status = status;
    await item.save();

    res.status(200).json({
      success: true,
      data: item,
      message: `Feedback marked as ${status}.`,
    });
  } catch (error) {
    next(error);
  }
};
