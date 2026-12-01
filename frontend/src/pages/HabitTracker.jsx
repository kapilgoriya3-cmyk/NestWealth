import React, { useState, useEffect, useCallback } from 'react';
import { Plus, CheckCircle2, Clock, Pencil, Trash2 } from 'lucide-react';
import Modal from '../components/Common/Modal';
import ConfirmModal from '../components/Common/ConfirmModal';
import { EmptyState, LoadingSpinner } from '../components/Common/EmptyState';
import { useToast } from '../components/Common/Toast';
import { useAuth } from '../context/AuthContext';
import { habitsAPI } from '../services/api';
import { getCurrencySymbol } from '../utils/formatters';

const HabitTracker = () => {
  const toast = useToast();
  const { currency } = useAuth();
  const currencySymbol = getCurrencySymbol(currency);

  const [habits, setHabits] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  const [formData, setFormData] = useState({
    name: '',
    frequency: 'Daily',
    streak: 0,
    status: 'Pending',
    icon: currencySymbol,
  });

  const fetchHabits = useCallback(async () => {
    try {
      setLoading(true);
      const res = await habitsAPI.getAll();
      if (res.data?.data) {
        setHabits(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load habits.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchHabits();
  }, [fetchHabits]);

  const openAddModal = () => {
    setEditingHabit(null);
    setFormData({
      name: '',
      frequency: 'Daily',
      streak: 0,
      status: 'Pending',
      icon: currencySymbol,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (h) => {
    setEditingHabit(h);
    setFormData({
      name: h.name,
      frequency: h.frequency,
      streak: h.streak,
      status: h.status,
      icon: h.icon || currencySymbol,
    });
    setIsModalOpen(true);
  };

  const handleToggleStatus = async (habit) => {
    const id = habit._id || habit.id;
    const prevSnapshot = habits;
    const isCompleted = habit.status === 'Completed';
    const newStatus = isCompleted ? 'Pending' : 'Completed';
    const newStreak = isCompleted ? Math.max(0, habit.streak - 1) : habit.streak + 1;

    setHabits((prev) =>
      prev.map((h) => ((h._id || h.id) === id ? { ...h, status: newStatus, streak: newStreak } : h))
    );

    try {
      const res = await habitsAPI.toggleStatus(id);
      if (res.data?.data) {
        setHabits((prev) => prev.map((h) => ((h._id || h.id) === id ? res.data.data : h)));
      }
      toast.success(res.data?.message || 'Habit status updated.');
    } catch (err) {
      setHabits(prevSnapshot);
      toast.error(err.response?.data?.message || 'Failed to update habit status.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const streakUnit =
      formData.frequency === 'Weekly'
        ? 'weeks'
        : formData.frequency === 'Monthly'
        ? 'months'
        : 'days';

    try {
      setSubmitting(true);
      if (editingHabit) {
        const id = editingHabit._id || editingHabit.id;
        const res = await habitsAPI.update(id, { ...formData, streakUnit });
        const updated = res.data?.data || { ...editingHabit, ...formData, streakUnit };
        setHabits((prev) => prev.map((h) => ((h._id || h.id) === id ? updated : h)));
        toast.success(res.data?.message || 'Habit updated.');
      } else {
        const res = await habitsAPI.create({ ...formData, streakUnit });
        if (res.data?.data) {
          setHabits((prev) => [...prev, res.data.data]);
        }
        toast.success(res.data?.message || 'Habit added.');
      }
      setIsModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save habit.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      setDeleting(true);
      await habitsAPI.delete(deleteTargetId);
      setHabits((prev) => prev.filter((h) => (h._id || h.id) !== deleteTargetId));
      toast.success('Habit deleted.');
      setDeleteTargetId(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete habit.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div className="page-header-info">
          <h2>Habit Tracker</h2>
          <p>Build better habits for a stronger financial future.</p>
        </div>

        <button type="button" className="btn-primary" onClick={openAddModal}>
          <Plus size={16} />
          <span>Add Habit</span>
        </button>
      </div>

      {/* Habit Table */}
      {loading && habits.length === 0 ? (
        <LoadingSpinner />
      ) : habits.length === 0 ? (
        <EmptyState
          message="No active financial habits found."
          actionText="Add New Habit"
          onAction={openAddModal}
        />
      ) : (
        <div className="table-card">
          <div className="table-responsive">
            <table className="custom-table">
              <thead>
                <tr>
                  <th>Habit</th>
                  <th>Frequency</th>
                  <th>Streak</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {habits.map((habit) => {
                  const isDone = habit.status === 'Completed';
                  const unit =
                    habit.streakUnit ||
                    (habit.frequency === 'Weekly'
                      ? 'weeks'
                      : habit.frequency === 'Monthly'
                      ? 'months'
                      : 'days');

                  return (
                    <tr key={habit._id || habit.id}>
                      <td>
                        <div className="habit-name-cell">
                          <span className="habit-icon-dot">{habit.icon || '✓'}</span>
                          <span>{habit.name}</span>
                        </div>
                      </td>
                      <td>{habit.frequency}</td>
                      <td style={{ fontWeight: 600 }}>
                        {habit.streak} {unit}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={`status-badge ${isDone ? 'completed' : 'pending'}`}
                          onClick={() => handleToggleStatus(habit)}
                          title="Click to toggle status"
                        >
                          {isDone ? (
                            <>
                              <CheckCircle2 size={12} />
                              <span>Completed</span>
                            </>
                          ) : (
                            <>
                              <Clock size={12} />
                              <span>Pending</span>
                            </>
                          )}
                        </button>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="action-btns" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="action-icon-btn"
                            onClick={() => openEditModal(habit)}
                            title="Edit Habit"
                            aria-label={`Edit ${habit.name}`}
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            className="action-icon-btn delete"
                            onClick={() => setDeleteTargetId(habit._id || habit.id)}
                            title="Delete Habit"
                            aria-label={`Delete ${habit.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Motivational Quote Card */}
      <div className="motivational-quote-card">
        <div className="quote-icon-bulb">💡</div>
        <div className="quote-content">
          <div className="quote-title">Motivational Quote</div>
          <div className="quote-text">
            “Discipline today builds the freedom you want tomorrow.”
          </div>
        </div>
        <div className="quote-plant-art">🌱</div>
      </div>

      {/* Add / Edit Habit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingHabit ? 'Edit Habit' : 'Add Habit'}
      >
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Habit Name</label>
            <input
              type="text"
              className="form-input"
              placeholder={`e.g. Save daily (${currencySymbol}200), Read investing book`}
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Frequency</label>
            <select
              className="form-select"
              value={formData.frequency}
              onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
            </select>
          </div>

          <div className="form-group">
            <label>Current Streak Count</label>
            <input
              type="number"
              min="0"
              className="form-input"
              value={formData.streak}
              onChange={(e) =>
                setFormData({ ...formData, streak: Math.max(0, parseInt(e.target.value, 10) || 0) })
              }
            />
          </div>

          <div className="form-group">
            <label>Status</label>
            <select
              className="form-select"
              value={formData.status}
              onChange={(e) => setFormData({ ...formData, status: e.target.value })}
            >
              <option value="Completed">Completed</option>
              <option value="Pending">Pending</option>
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
              {submitting ? 'Saving...' : editingHabit ? 'Update Habit' : 'Add Habit'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
        title="Delete Habit"
        message="Are you sure you want to delete this habit and its streak?"
        confirmText="Delete"
        type="danger"
        loading={deleting}
      />
    </div>
  );
};

export default HabitTracker;
