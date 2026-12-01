const test = require('node:test');
const assert = require('node:assert/strict');

const { escapeRegex } = require('../utils/regex');
const { getJwtSecret, generateToken, verifyToken } = require('../utils/jwt');
const {
  calculateTrend,
  filterByTimeframe,
  isInvestmentTransaction,
  buildMonthlyWealthHistory,
  computeAssetAllocation,
} = require('../utils/financeMetrics');
const { needsPeriodReset } = require('../controllers/habitController');
const { corsOriginValidator } = require('../server');

test('escapeRegex escapes regex metacharacters safely', () => {
  const input = 'a+b*(c)?[d]{1}^$.|\\';
  const escaped = escapeRegex(input);
  assert.doesNotThrow(() => new RegExp(escaped, 'i'));
  assert.equal(new RegExp(`^${escaped}$`).test(input), true);
  assert.equal(new RegExp(`^${escaped}$`).test('anything-else'), false);
});

test('JWT helper fails fast in production when JWT_SECRET is missing and supports rememberMe', () => {
  const prevEnv = process.env.NODE_ENV;
  const prevSecret = process.env.JWT_SECRET;

  try {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    assert.throws(() => getJwtSecret(), /JWT_SECRET/);

    process.env.JWT_SECRET = 'test_secret_123';
    const tokenLong = generateToken('user123', true);
    const tokenShort = generateToken('user123', false);
    const decodedLong = verifyToken(tokenLong);
    const decodedShort = verifyToken(tokenShort);
    assert.equal(decodedLong.id, 'user123');
    assert.equal(decodedShort.id, 'user123');
    assert.ok(decodedLong.exp > decodedShort.exp);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevSecret;
  }
});

test('financeMetrics computes trends, investments, history, and 100% asset allocation', () => {
  assert.equal(calculateTrend(0, 0, 'this month'), '0% this month');
  assert.equal(calculateTrend(150, 100), '+50% vs last month');
  assert.equal(calculateTrend(50, 100), '-50% vs last month');

  const seededInvestment = { type: 'expense', source: 'Investment', category: 'Others', amount: 5000, date: new Date('2026-10-26T10:00:00Z') };
  const salaryTx = { type: 'income', source: 'Salary', category: 'Job', amount: 40000, date: new Date('2026-10-29T10:00:00Z') };
  assert.equal(isInvestmentTransaction(seededInvestment), true);
  assert.equal(isInvestmentTransaction(salaryTx), false);

  const goals = [{ savedAmount: 10000, createdAt: new Date('2026-10-01T00:00:00Z') }];
  const { totalAssets, allocation } = computeAssetAllocation([salaryTx, seededInvestment], goals);
  assert.equal(totalAssets, 10000 + 5000 + 35000);
  const pctSum = allocation.reduce((s, item) => s + item.value, 0);
  assert.equal(pctSum, 100);

  const history = buildMonthlyWealthHistory([salaryTx, seededInvestment], goals, 6, new Date('2026-10-30T00:00:00Z'));
  assert.equal(history.length, 6);
  assert.equal(history[5].income, 40000);
  assert.equal(history[5].expenses, 5000);

  const filtered = filterByTimeframe(
    [
      { date: new Date('2026-11-25T00:00:00Z') },
      { date: new Date('2026-01-01T00:00:00Z') },
    ],
    '30d',
    new Date('2026-11-30T00:00:00Z')
  );
  assert.equal(filtered.length, 1);
});

test('needsPeriodReset detects stale completed habits across Daily/Weekly/Monthly cycles', () => {
  const now = new Date(2026, 10, 30, 10, 0, 0);
  assert.equal(
    needsPeriodReset({ status: 'Completed', frequency: 'Daily', lastCompletedDate: new Date(2026, 10, 29, 20, 0, 0) }, now),
    true
  );
  assert.equal(
    needsPeriodReset({ status: 'Completed', frequency: 'Daily', lastCompletedDate: new Date(2026, 10, 30, 6, 0, 0) }, now),
    false
  );
  assert.equal(
    needsPeriodReset({ status: 'Completed', frequency: 'Monthly', lastCompletedDate: new Date(2026, 9, 31, 10, 0, 0) }, now),
    true
  );
  assert.equal(
    needsPeriodReset({ status: 'Pending', frequency: 'Daily', lastCompletedDate: new Date(2026, 10, 1, 10, 0, 0) }, now),
    false
  );
});

test('corsOriginValidator blocks disallowed origins in production', () => {
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';

  try {
    let allowedErr = null;
    let allowedVal = null;
    corsOriginValidator('http://localhost:5173', (err, val) => {
      allowedErr = err;
      allowedVal = val;
    });
    assert.equal(allowedErr, null);
    assert.equal(allowedVal, true);

    let blockedErr = null;
    corsOriginValidator('https://evil.example.com', (err) => {
      blockedErr = err;
    });
    assert.ok(blockedErr instanceof Error);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});
