require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Transaction = require('../models/Transaction');
const Habit = require('../models/Habit');
const SavingsGoal = require('../models/SavingsGoal');
const Budget = require('../models/Budget');
const Feedback = require('../models/Feedback');

const seedData = async () => {
  try {
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
      console.error('MONGO_URI is not set. Please set it in backend/.env');
      process.exit(1);
    }

    await mongoose.connect(mongoUri, { dbName: process.env.DB_NAME || 'wealthtrack' });
    console.log('Connected to MongoDB Atlas...');

    // Clear existing collections
    await User.deleteMany();
    await Transaction.deleteMany();
    await Habit.deleteMany();
    await SavingsGoal.deleteMany();
    await Budget.deleteMany();
    await Feedback.deleteMany();
    console.log('Cleared existing collections.');

    // 1. Create primary Demo user (Kapil Goriya)
    const kapil = await User.create({
      name: 'Kapil Goriya',
      email: 'kapil@example.com',
      password: 'password123',
      role: 'admin',
      status: 'Active',
      currency: 'INR',
    });

    // 2. Create additional sample users for Admin view
    await User.create([
      {
        name: 'Rohit Sharma',
        email: 'rohit@example.com',
        password: 'password123',
        role: 'user',
        status: 'Active',
        createdAt: new Date('2026-09-05T09:00:00Z'),
      },
      {
        name: 'Sneha Patel',
        email: 'sneha@example.com',
        password: 'password123',
        role: 'user',
        status: 'Active',
        createdAt: new Date('2026-08-28T14:20:00Z'),
      },
      {
        name: 'Amit Verma',
        email: 'amit@example.com',
        password: 'password123',
        role: 'user',
        status: 'Inactive',
        createdAt: new Date('2026-08-20T11:10:00Z'),
      },
      {
        name: 'Priya Nair',
        email: 'priya@example.com',
        password: 'password123',
        role: 'user',
        status: 'Active',
        createdAt: new Date('2026-08-10T16:00:00Z'),
      },
    ]);

    // 3. Transactions for Kapil (exact values from reference screenshot)
    await Transaction.create([
      {
        user: kapil._id,
        type: 'income',
        source: 'Salary',
        category: 'Job',
        amount: 42500,
        date: new Date('2026-10-29T09:30:00Z'),
        notes: 'Monthly salary payout',
      },
      {
        user: kapil._id,
        type: 'income',
        source: 'Freelance',
        category: 'Online Work',
        amount: 4000,
        date: new Date('2026-10-15T15:00:00Z'),
        notes: 'Website UI redesign project',
      },
      {
        user: kapil._id,
        type: 'income',
        source: 'Scholarship',
        category: 'Education',
        amount: 5000,
        date: new Date('2026-10-05T12:00:00Z'),
        notes: 'Research stipend',
      },
      {
        user: kapil._id,
        type: 'expense',
        source: 'Food & Dining',
        category: 'Food & Dining',
        amount: 1250,
        date: new Date('2026-10-28T19:45:00Z'),
        notes: 'Weekend dinner with friends',
      },
      {
        user: kapil._id,
        type: 'expense',
        source: 'Transport',
        category: 'Transport',
        amount: 600,
        date: new Date('2026-10-27T08:15:00Z'),
        notes: 'Metro pass recharge',
      },
      {
        user: kapil._id,
        type: 'expense',
        source: 'Investment',
        category: 'Others',
        amount: 5000,
        date: new Date('2026-10-26T10:00:00Z'),
        notes: 'Nifty 50 Index SIP',
      },
      {
        user: kapil._id,
        type: 'expense',
        source: 'Freelance tools',
        category: 'Others',
        amount: 7500,
        date: new Date('2026-09-28T17:30:00Z'),
        notes: 'Cloud hosting & development licenses',
      },
    ]);

    // 4. Habits for Kapil (exact values from reference screenshot)
    await Habit.create([
      {
        user: kapil._id,
        name: 'Save daily (₹200)',
        frequency: 'Daily',
        streak: 12,
        streakUnit: 'days',
        status: 'Completed',
        icon: '₹',
      },
      {
        user: kapil._id,
        name: 'Track expenses',
        frequency: 'Daily',
        streak: 8,
        streakUnit: 'days',
        status: 'Completed',
        icon: '▤',
      },
      {
        user: kapil._id,
        name: 'Limit eating out',
        frequency: 'Weekly',
        streak: 3,
        streakUnit: 'weeks',
        status: 'Completed',
        icon: '◉',
      },
      {
        user: kapil._id,
        name: 'Invest monthly',
        frequency: 'Monthly',
        streak: 1,
        streakUnit: 'months',
        status: 'Completed',
        icon: '↗',
      },
    ]);

    // 5. Savings Goals for Kapil (exact values from reference screenshot)
    await SavingsGoal.create([
      {
        user: kapil._id,
        name: 'Emergency Fund',
        targetAmount: 100000,
        savedAmount: 30000,
        targetDate: new Date('2026-12-31T23:59:59Z'),
        icon: '🛡️',
        iconType: 'shield',
        category: 'Emergency',
      },
      {
        user: kapil._id,
        name: 'Vacation Trip',
        targetAmount: 50000,
        savedAmount: 15000,
        targetDate: new Date('2027-06-30T23:59:59Z'),
        icon: '✈️',
        iconType: 'plane',
        category: 'Travel',
      },
      {
        user: kapil._id,
        name: 'New Laptop',
        targetAmount: 80000,
        savedAmount: 20000,
        targetDate: new Date('2027-12-31T23:59:59Z'),
        icon: '💻',
        iconType: 'laptop',
        category: 'Tech',
      },
    ]);

    // 6. Sample Monthly Budgets for current month
    const now = new Date();
    await Budget.create([
      {
        user: kapil._id,
        category: 'Food & Dining',
        monthlyLimit: 6000,
        month: now.getMonth() + 1,
        year: now.getFullYear(),
      },
      {
        user: kapil._id,
        category: 'Transport',
        monthlyLimit: 2500,
        month: now.getMonth() + 1,
        year: now.getFullYear(),
      },
    ]);

    console.log('✅ Demo data successfully seeded for Kapil Goriya (kapil@example.com / password123)!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Seeding error:', error);
    process.exit(1);
  }
};

seedData();
