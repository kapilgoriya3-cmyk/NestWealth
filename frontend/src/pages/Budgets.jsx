import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, AlertTriangle, CheckCircle2, PieChart } from 'lucide-react';
import Modal from '../components/Common/Modal';
import ConfirmModal from '../components/Common/ConfirmModal';
import { EmptyState, LoadingSpinner } from '../components/Common/EmptyState';
import { useToast } from '../components/Common/Toast';
import { useAuth } from '../context/AuthContext';
import { budgetsAPI, transactionsAPI } from '../services/api';
import { formatCurrency, getCurrencySymbol } from '../utils/formatters';

const MONTH_OPTIONS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const Budgets = () => {
  const toast = useToast();
  const { currency } = useAuth();
  const currencySymbol = getCurrencySymbol(currency);

  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [budgets, setBudgets] = useState([]);
  const [categories, setCategories] = useState([
    'Food & Dining',
    'Transport',
    'Rent',
    'Utilities',
    'Entertainment',
    'Shopping',
    'Healthcare',
    'Others',
  ]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [formData, setFormData] = useState({
    category: 'Food & Dining',
    monthlyLimit: '',
  });

  const fetchBudgets = useCallback(async () => {
    try {
      setLoading(true);
      const res = await budgetsAPI.getAll({ month, year });
      setBudgets(res.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load budgets.');
    } finally {
      setLoading(false);
    }
  }, [month, year, toast]);

  useEffect(() => {
    fetchBudgets();
  }, [fetchBudgets]);

  useEffect(() => {
    transactionsAPI
      .getCategories()
      .then((res) => {
        if (res.data?.data?.length) setCategories(res.data.data);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const limit = parseFloat(formData.monthlyLimit);
    if (!Number.isFinite(limit) || limit < 1) {
      toast.error('Monthly limit must be at least 1.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await budgetsAPI.save({
        category: formData.category,
        monthlyLimit: limit,
        month,
        year,
      });
      toast.success(res.data?.message || 'Budget saved.');
      setIsModalOpen(false);
      setFormData({ category: 'Food & Dining', monthlyLimit: '' });
      fetchBudgets();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save budget.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      setDeleting(true);
      await budgetsAPI.delete(deleteTargetId);
      setBudgets((prev) => prev.filter((b) => b._id !== deleteTargetId));
      toast.success('Budget deleted.');
      setDeleteTargetId(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete budget.');
    } finally {
      setDeleting(false);
    }
  };

  const totalBudgeted = budgets.reduce((s, b) => s + b.monthlyLimit, 0);
  const totalSpent = budgets.reduce((s, b) => s + b.spent, 0);

  return (
    <div>
      <div className="page-header">
        <div className="page-header-info">
          <h2>Monthly Budgets</h2>
          <p>Set spending limits per category and track live monthly utilization.</p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="form-select"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            style={{ width: 'auto', minWidth: '125px' }}
            aria-label="Budget month"
          >
            {MONTH_OPTIONS.map((name, idx) => (
              <option key={name} value={idx + 1}>
                {name}
              </option>
            ))}
          </select>

          <input
            type="number"
            className="form-input"
            value={year}
            onChange={(e) => setYear(Number(e.target.value) || now.getFullYear())}
            style={{ width: '90px' }}
            aria-label="Budget year"
          />

          <button type="button" className="btn-primary" onClick={() => setIsModalOpen(true)}>
            <Plus size={16} />
            <span>Set Budget</span>
          </button>
        </div>
      </div>

      {budgets.length > 0 && (
        <div className="stats-grid" style={{ marginBottom: '20px' }}>
          <div className="stat-card">
            <div className="stat-card-header">
              <span>Total Budgeted</span>
              <PieChart size={16} color="#4389E8" />
            </div>
            <div className="stat-amount">{formatCurrency(totalBudgeted, currency)}</div>
            <span className="stat-trend positive">
              {MONTH_OPTIONS[month - 1]} {year}
            </span>
          </div>
          <div className="stat-card">
            <div className="stat-card-header">
              <span>Tracked Spending</span>
              <AlertTriangle size={16} color={totalSpent > totalBudgeted ? '#ED5B69' : '#10B981'} />
            </div>
            <div className="stat-amount">{formatCurrency(totalSpent, currency)}</div>
            <span className={`stat-trend ${totalSpent > totalBudgeted ? 'negative' : 'positive'}`}>
              {totalBudgeted > 0 ? Math.round((totalSpent / totalBudgeted) * 100) : 0}% of total limits
            </span>
          </div>
        </div>
      )}

      {loading ? (
        <LoadingSpinner text="Loading monthly budgets..." />
      ) : budgets.length === 0 ? (
        <EmptyState
          message={`No budgets configured for ${MONTH_OPTIONS[month - 1]} ${year}.`}
          actionText="Create Category Budget"
          onAction={() => setIsModalOpen(true)}
        />
      ) : (
        <div className="goals-grid">
          {budgets.map((b) => {
            const clampedPct = Math.min(100, b.percentage);
            const barColor =
              b.status === 'exceeded'
                ? '#ED5B69'
                : b.status === 'warning'
                ? '#E8A332'
                : '#10B981';

            return (
              <div key={b._id} className="goal-card">
                <div className="goal-card-top">
                  <div
                    className="goal-icon-badge"
                    style={{
                      backgroundColor:
                        b.status === 'exceeded'
                          ? '#FFF0F1'
                          : b.status === 'warning'
                          ? '#FFF4DF'
                          : '#E4F8F1',
                      color: barColor,
                    }}
                  >
                    {b.status === 'healthy' ? <CheckCircle2 size={20} /> : <AlertTriangle size={20} />}
                  </div>

                  <div className="goal-info">
                    <div className="goal-name">{b.category}</div>
                    <div className="goal-numbers">
                      {formatCurrency(b.spent, currency)} / {formatCurrency(b.monthlyLimit, currency)}
                    </div>
                  </div>

                  <div className="goal-percent-text" style={{ color: barColor }}>
                    {b.percentage}%
                  </div>
                </div>

                <div className="goal-progress-bar">
                  <div
                    className="goal-progress-fill"
                    style={{ width: `${clampedPct}%`, backgroundColor: barColor }}
                  />
                </div>

                <div className="goal-footer">
                  <span style={{ color: b.overBy > 0 ? '#DC2626' : '#64748B', fontWeight: b.overBy > 0 ? 600 : 400 }}>
                    {b.overBy > 0
                      ? `Over budget by ${formatCurrency(b.overBy, currency)}`
                      : `${formatCurrency(b.remaining, currency)} remaining`}
                  </span>

                  <button
                    type="button"
                    className="action-icon-btn delete"
                    onClick={() => setDeleteTargetId(b._id)}
                    title="Delete budget"
                    aria-label={`Delete ${b.category} budget`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title="Set Monthly Category Budget">
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Category</label>
            <input
              type="text"
              list="budget-category-list"
              className="form-input"
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              required
            />
            <datalist id="budget-category-list">
              {categories.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div className="form-group">
            <label>Monthly Limit ({currencySymbol})</label>
            <input
              type="number"
              min="1"
              step="any"
              className="form-input"
              placeholder="e.g. 6000"
              value={formData.monthlyLimit}
              onChange={(e) => setFormData({ ...formData, monthlyLimit: e.target.value })}
              required
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Budget'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
        title="Delete Budget"
        message="Remove this monthly category budget?"
        confirmText="Delete"
        type="danger"
        loading={deleting}
      />
    </div>
  );
};

export default Budgets;
