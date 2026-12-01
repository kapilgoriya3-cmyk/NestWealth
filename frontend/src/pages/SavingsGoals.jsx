import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Shield, Plane, Laptop, Pencil, Trash2 } from 'lucide-react';
import Modal from '../components/Common/Modal';
import ConfirmModal from '../components/Common/ConfirmModal';
import { EmptyState, LoadingSpinner } from '../components/Common/EmptyState';
import { useToast } from '../components/Common/Toast';
import { useAuth } from '../context/AuthContext';
import { goalsAPI } from '../services/api';
import { formatCurrency, formatDate, getCurrencySymbol } from '../utils/formatters';

const SavingsGoals = () => {
  const toast = useToast();
  const { currency } = useAuth();
  const currencySymbol = getCurrencySymbol(currency);

  const [goals, setGoals] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [selectedGoal, setSelectedGoal] = useState(null);
  const [depositAmount, setDepositAmount] = useState('');
  const [recordTransferTx, setRecordTransferTx] = useState(true);
  const [editingGoal, setEditingGoal] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  const [formData, setFormData] = useState({
    name: '',
    targetAmount: '',
    savedAmount: '',
    targetDate: '2027-12-31',
    iconType: 'shield',
  });

  const fetchGoals = useCallback(async () => {
    try {
      setLoading(true);
      const res = await goalsAPI.getAll();
      if (res.data?.data) {
        setGoals(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error loading savings goals.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchGoals();
  }, [fetchGoals]);

  const openAddModal = () => {
    setEditingGoal(null);
    setFormData({
      name: '',
      targetAmount: '',
      savedAmount: '0',
      targetDate: '2027-12-31',
      iconType: 'shield',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (goal) => {
    setEditingGoal(goal);
    setFormData({
      name: goal.name,
      targetAmount: goal.targetAmount,
      savedAmount: goal.savedAmount,
      targetDate: goal.targetDate ? new Date(goal.targetDate).toISOString().split('T')[0] : '',
      iconType: goal.iconType || 'shield',
    });
    setIsModalOpen(true);
  };

  const openDepositModal = (goal) => {
    setSelectedGoal(goal);
    setDepositAmount('');
    setRecordTransferTx(true);
    setIsDepositModalOpen(true);
  };

  const handleDepositSubmit = async (e) => {
    e.preventDefault();
    const amount = parseFloat(depositAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Please enter a deposit amount greater than zero.');
      return;
    }

    const goalId = selectedGoal._id || selectedGoal.id;
    try {
      setSubmitting(true);
      const res = await goalsAPI.addMoney(goalId, amount, recordTransferTx);
      const updatedGoal = res.data?.data;
      setGoals((prev) =>
        prev.map((g) =>
          (g._id || g.id) === goalId
            ? updatedGoal || { ...g, savedAmount: (g.savedAmount || 0) + amount }
            : g
        )
      );
      window.dispatchEvent(new CustomEvent('nestwealth:transaction-updated'));
      toast.success(`Added ${formatCurrency(amount, currency)} to "${selectedGoal.name}".`);
      setIsDepositModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add money to goal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      name: formData.name,
      targetAmount: parseFloat(formData.targetAmount),
      savedAmount: parseFloat(formData.savedAmount || 0),
      targetDate: formData.targetDate,
      iconType: formData.iconType,
    };

    try {
      setSubmitting(true);
      if (editingGoal) {
        const id = editingGoal._id || editingGoal.id;
        const res = await goalsAPI.update(id, payload);
        const updated = res.data?.data || { ...editingGoal, ...payload };
        setGoals((prev) => prev.map((g) => ((g._id || g.id) === id ? updated : g)));
        toast.success(res.data?.message || 'Savings goal updated.');
      } else {
        const res = await goalsAPI.create(payload);
        if (res.data?.data) {
          setGoals((prev) => [res.data.data, ...prev]);
        }
        toast.success(res.data?.message || 'Savings goal created.');
      }
      window.dispatchEvent(new CustomEvent('nestwealth:transaction-updated'));
      setIsModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save goal.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      setDeleting(true);
      await goalsAPI.delete(deleteTargetId);
      setGoals((prev) => prev.filter((g) => (g._id || g.id) !== deleteTargetId));
      window.dispatchEvent(new CustomEvent('nestwealth:transaction-updated'));
      toast.success('Savings goal deleted.');
      setDeleteTargetId(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete goal.');
    } finally {
      setDeleting(false);
    }
  };

  const renderIcon = (type) => {
    switch (type) {
      case 'plane':
        return <Plane size={20} />;
      case 'laptop':
        return <Laptop size={20} />;
      default:
        return <Shield size={20} />;
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-info">
          <h2>Savings Goals</h2>
          <p>Set goals, track progress, achieve your dreams.</p>
        </div>

        <button type="button" className="btn-primary" onClick={openAddModal}>
          <Plus size={16} />
          <span>Add Goal</span>
        </button>
      </div>

      {/* Goals Cards List */}
      {loading && goals.length === 0 ? (
        <LoadingSpinner />
      ) : goals.length === 0 ? (
        <EmptyState
          message="No savings goals yet. Create one to start saving!"
          actionText="Create Goal"
          onAction={openAddModal}
        />
      ) : (
        <div className="goals-grid">
          {goals.map((goal) => {
            const pct = Math.min(
              100,
              Math.round(((goal.savedAmount || 0) / (goal.targetAmount || 1)) * 100)
            );
            const iconType =
              goal.iconType ||
              (goal.name.toLowerCase().includes('vacation')
                ? 'plane'
                : goal.name.toLowerCase().includes('laptop')
                ? 'laptop'
                : 'shield');
            const color = iconType === 'plane' ? '#0AA779' : iconType === 'laptop' ? '#8B68EB' : '#4389E8';
            const bg = iconType === 'plane' ? '#E4F8F1' : iconType === 'laptop' ? '#F2EFFF' : '#EDF4FF';

            return (
              <div key={goal._id || goal.id} className="goal-card">
                <div className="goal-card-top">
                  <div className="goal-icon-badge" style={{ backgroundColor: bg, color }}>
                    {renderIcon(iconType)}
                  </div>

                  <div className="goal-info">
                    <div className="goal-name">{goal.name}</div>
                    <div className="goal-numbers">
                      {formatCurrency(goal.savedAmount, currency)} / {formatCurrency(goal.targetAmount, currency)}
                    </div>
                  </div>

                  <div className="goal-percent-text">{pct}%</div>
                </div>

                {/* Green Progress Bar */}
                <div className="goal-progress-bar">
                  <div className="goal-progress-fill" style={{ width: `${pct}%` }} />
                </div>

                <div className="goal-footer">
                  <span>Target Date: {formatDate(goal.targetDate)}</span>

                  <div className="goal-actions">
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ padding: '4px 10px', fontSize: '11px', borderRadius: '5px' }}
                      onClick={() => openDepositModal(goal)}
                    >
                      + Add Money
                    </button>
                    <button
                      type="button"
                      className="action-icon-btn"
                      onClick={() => openEditModal(goal)}
                      title="Edit"
                      aria-label={`Edit ${goal.name}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="action-icon-btn delete"
                      onClick={() => setDeleteTargetId(goal._id || goal.id)}
                      title="Delete"
                      aria-label={`Delete ${goal.name}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Goal Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingGoal ? 'Edit Savings Goal' : 'Create Savings Goal'}
      >
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Goal Name</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Emergency Fund, Vacation, New Laptop"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Target Amount ({currencySymbol})</label>
            <input
              type="number"
              min="1"
              step="any"
              className="form-input"
              placeholder="100000"
              value={formData.targetAmount}
              onChange={(e) => setFormData({ ...formData, targetAmount: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Already Saved ({currencySymbol})</label>
            <input
              type="number"
              min="0"
              step="any"
              className="form-input"
              value={formData.savedAmount}
              onChange={(e) => setFormData({ ...formData, savedAmount: e.target.value })}
            />
          </div>

          <div className="form-group">
            <label>Target Completion Date</label>
            <input
              type="date"
              className="form-input"
              value={formData.targetDate}
              onChange={(e) => setFormData({ ...formData, targetDate: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Goal Category / Icon</label>
            <select
              className="form-select"
              value={formData.iconType}
              onChange={(e) => setFormData({ ...formData, iconType: e.target.value })}
            >
              <option value="shield">🛡️ Safety / Emergency</option>
              <option value="plane">✈️ Travel / Vacation</option>
              <option value="laptop">💻 Tech / Gadgets</option>
            </select>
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
              {submitting ? 'Saving...' : editingGoal ? 'Update Goal' : 'Create Goal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Deposit Modal */}
      <Modal
        isOpen={isDepositModalOpen}
        onClose={() => setIsDepositModalOpen(false)}
        title={`Add Money to ${selectedGoal?.name || 'Goal'}`}
      >
        <form onSubmit={handleDepositSubmit}>
          <div className="form-group">
            <label>Deposit Amount ({currencySymbol})</label>
            <input
              type="number"
              min="1"
              step="any"
              className="form-input"
              placeholder="e.g. 5000"
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              required
              autoFocus
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              color: '#475569',
              marginBottom: '16px',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={recordTransferTx}
              onChange={(e) => setRecordTransferTx(e.target.checked)}
            />
            <span>Record as a Savings transfer in Transactions (keeps Net Worth balanced)</span>
          </label>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setIsDepositModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Depositing...' : 'Confirm Deposit'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
        title="Delete Savings Goal"
        message="Are you sure you want to delete this savings goal?"
        confirmText="Delete"
        type="danger"
        loading={deleting}
      />
    </div>
  );
};

export default SavingsGoals;
