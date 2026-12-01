const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
const { isDBConnected } = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const { securityHeaders } = require('./middleware/security');
const { startReminderWorker, stopReminderWorker } = require('./services/plannerReminderWorker');

// Route imports
const authRoutes = require('./routes/authRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const habitRoutes = require('./routes/habitRoutes');
const goalRoutes = require('./routes/goalRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const adminRoutes = require('./routes/adminRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const budgetRoutes = require('./routes/budgetRoutes');
const feedbackRoutes = require('./routes/feedbackRoutes');
const plannerRoutes = require('./routes/plannerRoutes');
const notificationRoutes = require('./routes/notificationRoutes');

const app = express();

// Security headers
app.use(securityHeaders);

// CORS configuration
const allowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  process.env.CLIENT_URL,
].filter(Boolean);

const corsOriginValidator = (origin, callback) => {
  // Allow requests with no origin (mobile apps, curl, same-origin server calls)
  if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
    return callback(null, true);
  }
  return callback(new Error(`Origin ${origin} is not allowed by CORS policy.`));
};

app.use(
  cors({
    origin: corsOriginValidator,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Body parsers
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Health Check API
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'online',
    service: 'NestWealth API',
    database: isDBConnected() ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/transactions', transactionRoutes);
app.use('/api/habits', habitRoutes);
app.use('/api/goals', goalRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/budgets', budgetRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/planner', plannerRoutes);
app.use('/api/notifications', notificationRoutes);

// 404 Route handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `Cannot ${req.method} ${req.originalUrl}`,
  });
});

// Centralized error handler
app.use(errorHandler);

if (require.main === module) {
  connectDB();
  startReminderWorker();

  const PORT = process.env.PORT || 5000;
  const server = app.listen(PORT, () => {
    console.log(`🚀 NestWealth Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  });

  server.on('close', () => {
    stopReminderWorker();
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`❌ Port ${PORT} is already in use by another process. Please terminate the process or change PORT in .env.`);
    } else {
      console.error(`❌ Server error: ${err.message}`);
    }
    process.exit(1);
  });

  process.on('unhandledRejection', (err) => {
    console.error(`Unhandled Rejection Error: ${err.message}`);
  });
}

module.exports = app;
module.exports.corsOriginValidator = corsOriginValidator;
