import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  CheckCircle2,
  Circle,
  SkipForward,
  CalendarClock,
  Pencil,
  Trash2,
  Clock,
  ChevronLeft,
  ChevronRight,
  Target,
  Bell,
} from 'lucide-react';
import Modal from '../Common/Modal';
import ConfirmModal from '../Common/ConfirmModal';
import { EmptyState, LoadingSpinner } from '../Common/EmptyState';
import { useToast } from '../Common/Toast';
import { plannerAPI } from '../../services/api';
import {
  PLANNER_CATEGORIES,
  PLANNER_PRIORITIES,
  TASK_STATUSES,
  PRIORITY_STYLES,
  CATEGORY_COLORS,
  getBrowserTimeZone,
  getLocalDateKey,
  shiftDateKey,
} from './plannerHelpers';

const DailyTasksTab = ({ goals = [], selectedDate, onDateChange, onDataChanged }) => {
  const toast = useToast();

  const [tasks, setTasks] = useState([]);
  const [stats, setStats] = useState({
    totalTasks: 0,
    completedTasks: 0,
    pendingTasks: 0,
    skippedTasks: 0,
    completionPercentage: 0,
  });
  const [loading, setLoading] = useState(true);

  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  // Add/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Reschedule Modal
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');

  // Delete Confirm
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    date: selectedDate,
    startTime: '',
    durationMinutes: 30,
    category: 'Personal',
    priority: 'Medium',
    status: 'Pending',
    monthlyGoal: '',
    weeklyMilestone: '',
    reminderEnabled: false,
    reminderTime: '09:00',
  });

  const fetchTasks = useCallback(async () => {
    try {
      setLoading(true);
      const params = { date: selectedDate };
      if (statusFilter) params.status = statusFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (priorityFilter) params.priority = priorityFilter;

      const res = await plannerAPI.getTasks(params);
      setTasks(res.data?.data || []);
      if (res.data?.stats) setStats(res.data.stats);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [selectedDate, statusFilter, categoryFilter, priorityFilter, toast]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const openAddModal = () => {
    setEditingTask(null);
    setFormData({
      title: '',
      description: '',
      date: selectedDate,
      startTime: '',
      durationMinutes: 30,
      category: 'Personal',
      priority: 'Medium',
      status: 'Pending',
      monthlyGoal: '',
      weeklyMilestone: '',
      reminderEnabled: false,
      reminderTime: '09:00',
    });
    setModalOpen(true);
  };

  const openEditModal = (task) => {
    setEditingTask(task);
    setFormData({
      title: task.title || '',
      description: task.description || '',
      date: task.dateKey || selectedDate,
      startTime: task.startTime || '',
      durationMinutes: task.durationMinutes || 30,
      category: task.category || 'Personal',
      priority: task.priority || 'Medium',
      status: task.status || 'Pending',
      monthlyGoal: task.monthlyGoal?._id || task.monthlyGoal || '',
      weeklyMilestone: task.weeklyMilestone?._id || task.weeklyMilestone || '',
      reminderEnabled: Boolean(task.reminderEnabled),
      reminderTime: task.reminderTime || task.startTime || '09:00',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim()) {
      toast.error('Please enter a task title.');
      return;
    }

    const payload = {
      ...formData,
      durationMinutes: parseInt(formData.durationMinutes, 10) || 30,
      monthlyGoal: formData.monthlyGoal || null,
      weeklyMilestone: formData.weeklyMilestone || null,
      reminderEnabled: Boolean(formData.reminderEnabled),
      reminderTime: formData.reminderEnabled
        ? formData.reminderTime || formData.startTime || '09:00'
        : '',
      reminderTimezone: getBrowserTimeZone(),
    };

    try {
      setSubmitting(true);
      if (editingTask) {
        const res = await plannerAPI.updateTask(editingTask._id, payload);
        toast.success(res.data?.message || 'Task updated.');
      } else {
        const res = await plannerAPI.createTask(payload);
        toast.success(res.data?.message || 'Task added.');
      }
      setModalOpen(false);
      await fetchTasks();
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (task, nextStatus) => {
    try {
      const res = await plannerAPI.updateTaskStatus(task._id, nextStatus);
      toast.success(res.data?.message || `Task marked ${nextStatus}.`);
      await fetchTasks();
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update task status.');
    }
  };

  const handlePriorityChange = async (task, newPriority) => {
    try {
      await plannerAPI.updateTask(task._id, { priority: newPriority });
      toast.success(`Priority changed to ${newPriority}.`);
      await fetchTasks();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update priority.');
    }
  };

  const openReschedule = (task) => {
    setRescheduleTarget(task);
    setRescheduleDate(shiftDateKey(task.dateKey || selectedDate, 1));
    setRescheduleTime(task.startTime || '');
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate) return;
    try {
      setSubmitting(true);
      const res = await plannerAPI.rescheduleTask(rescheduleTarget._id, {
        date: rescheduleDate,
        startTime: rescheduleTime,
      });
      toast.success(res.data?.message || 'Task rescheduled.');
      setRescheduleTarget(null);
      await fetchTasks();
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reschedule task.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      setDeleting(true);
      await plannerAPI.deleteTask(deleteTargetId);
      toast.success('Task deleted.');
      setDeleteTargetId(null);
      await fetchTasks();
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete task.');
    } finally {
      setDeleting(false);
    }
  };

  const selectedGoalObj = goals.find((g) => g._id === formData.monthlyGoal);
  const availableMilestones = selectedGoalObj?.milestones || [];

  return (
    <div>
      {/* Date Navigation & Progress Bar */}
      <div
        className="card-panel"
        style={{
          padding: '14px 16px',
          marginBottom: '16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '7px 10px' }}
            onClick={() => onDateChange(shiftDateKey(selectedDate, -1))}
            aria-label="Previous day"
          >
            <ChevronLeft size={16} />
          </button>

          <input
            type="date"
            className="form-input"
            value={selectedDate}
            onChange={(e) => e.target.value && onDateChange(e.target.value)}
            style={{ width: '150px', height: '36px' }}
            aria-label="Selected date"
          />

          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '7px 10px' }}
            onClick={() => onDateChange(shiftDateKey(selectedDate, 1))}
            aria-label="Next day"
          >
            <ChevronRight size={16} />
          </button>

          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '7px 12px', fontSize: '12px' }}
            onClick={() => onDateChange(getLocalDateKey())}
          >
            Today
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <select
            className="form-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ width: 'auto', height: '36px', fontSize: '12px' }}
            aria-label="Filter by status"
          >
            <option value="">All Statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            className="form-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{ width: 'auto', height: '36px', fontSize: '12px' }}
            aria-label="Filter by category"
          >
            <option value="">All Categories</option>
            {PLANNER_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            className="form-select"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            style={{ width: 'auto', height: '36px', fontSize: '12px' }}
            aria-label="Filter by priority"
          >
            <option value="">All Priorities</option>
            {PLANNER_PRIORITIES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>

          <button type="button" className="btn-primary" onClick={openAddModal}>
            <Plus size={15} />
            <span>Add Task</span>
          </button>
        </div>
      </div>

      {/* Daily Progress Strip */}
      <div className="card-panel" style={{ padding: '14px 18px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '8px' }}>
          <span style={{ fontSize: '13px', fontWeight: 700, color: '#102A3D' }}>
            Daily Progress for {selectedDate}
          </span>
          <span style={{ fontSize: '12px', color: '#475569', fontWeight: 600 }}>
            {stats.completedTasks} / {stats.totalTasks} completed ({stats.completionPercentage}%) •{' '}
            {stats.pendingTasks} pending
          </span>
        </div>
        <div className="goal-progress-bar" style={{ height: '8px', margin: 0 }}>
          <div className="goal-progress-fill" style={{ width: `${stats.completionPercentage}%` }} />
        </div>
      </div>

      {/* Tasks List */}
      {loading ? (
        <LoadingSpinner text="Loading scheduled tasks..." />
      ) : tasks.length === 0 ? (
        <EmptyState
          message={`No tasks scheduled for ${selectedDate}.`}
          actionText="Create Task"
          onAction={openAddModal}
        />
      ) : (
        <div className="planner-task-list">
          {tasks.map((task) => {
            const isDone = task.status === 'Completed';
            const isSkipped = task.status === 'Skipped';
            const prioStyle = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.Medium;
            const catStyle = CATEGORY_COLORS[task.category] || CATEGORY_COLORS.Other;

            return (
              <div
                key={task._id}
                className={`planner-task-card ${isDone ? 'completed' : isSkipped ? 'skipped' : ''}`}
              >
                <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start', flex: 1 }}>
                  <button
                    type="button"
                    onClick={() => handleStatusChange(task, isDone ? 'Pending' : 'Completed')}
                    title={isDone ? 'Mark Pending' : 'Mark Completed'}
                    aria-label={isDone ? `Mark ${task.title} pending` : `Mark ${task.title} completed`}
                    style={{
                      background: 'none',
                      marginTop: '2px',
                      color: isDone ? '#10B981' : '#94A3B8',
                      flexShrink: 0,
                    }}
                  >
                    {isDone ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                  </button>

                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '14px',
                        color: isDone ? '#64748B' : '#102A3D',
                        textDecoration: isDone ? 'line-through' : 'none',
                        marginBottom: '4px',
                      }}
                    >
                      {task.title}
                    </div>

                    {task.description && (
                      <p style={{ fontSize: '12.5px', color: '#64748B', marginBottom: '8px' }}>
                        {task.description}
                      </p>
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                      <span className="planner-pill" style={{ backgroundColor: catStyle.bg, color: catStyle.color }}>
                        {task.category}
                      </span>

                      <span className="planner-pill" style={{ backgroundColor: prioStyle.bg, color: prioStyle.color }}>
                        {task.priority}
                      </span>

                      <span className="planner-pill" style={{ backgroundColor: '#F1F5F9', color: '#475569' }}>
                        <Clock size={11} />
                        {task.startTime ? `${task.startTime} • ` : ''}
                        {task.durationMinutes} min
                      </span>

                      {task.status === 'Skipped' && (
                        <span className="planner-pill" style={{ backgroundColor: '#E2E8F0', color: '#475569' }}>
                          Skipped
                        </span>
                      )}

                      {task.reminderEnabled && (
                        <span
                          className="planner-pill"
                          style={{
                            backgroundColor: isDone
                              ? '#F1F5F9'
                              : task.reminderSentAt
                              ? '#ECFDF5'
                              : '#FFFBEB',
                            color: isDone
                              ? '#64748B'
                              : task.reminderSentAt
                              ? '#047857'
                              : '#B45309',
                          }}
                          title={`Triggers on ${task.dateKey} at ${task.reminderTime || '09:00'} (${
                            task.reminderTimezone || 'UTC'
                          })`}
                        >
                          <Bell size={11} />
                          {task.reminderTime || '09:00'} •{' '}
                          {isDone ? 'Completed' : task.reminderSentAt ? 'Notified' : 'Reminder On'}
                        </span>
                      )}

                      {task.monthlyGoal && (
                        <span className="planner-pill" style={{ backgroundColor: '#ECFDF5', color: '#047857' }}>
                          <Target size={11} />
                          {task.monthlyGoal.title}
                          {task.weeklyMilestone ? ` • ${task.weeklyMilestone.title}` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  <select
                    className="form-select"
                    value={task.priority}
                    onChange={(e) => handlePriorityChange(task, e.target.value)}
                    style={{ height: '30px', fontSize: '11.5px', padding: '2px 8px', width: 'auto' }}
                    aria-label={`Priority for ${task.title}`}
                  >
                    {PLANNER_PRIORITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>

                  {!isDone && (
                    <>
                      <button
                        type="button"
                        className="action-icon-btn"
                        onClick={() => handleStatusChange(task, isSkipped ? 'Pending' : 'Skipped')}
                        title={isSkipped ? 'Restore to Pending' : 'Mark Skipped'}
                        aria-label={`Skip ${task.title}`}
                      >
                        <SkipForward size={14} />
                      </button>
                      <button
                        type="button"
                        className="action-icon-btn"
                        onClick={() => openReschedule(task)}
                        title="Reschedule task"
                        aria-label={`Reschedule ${task.title}`}
                      >
                        <CalendarClock size={14} />
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    className="action-icon-btn"
                    onClick={() => openEditModal(task)}
                    title="Edit task"
                    aria-label={`Edit ${task.title}`}
                  >
                    <Pencil size={14} />
                  </button>

                  <button
                    type="button"
                    className="action-icon-btn delete"
                    onClick={() => setDeleteTargetId(task._id)}
                    title="Delete task"
                    aria-label={`Delete ${task.title}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Task Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingTask ? 'Edit Daily Task' : 'Create Daily Task'}
      >
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Task Title</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Review monthly investment budget"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Description (Optional)</label>
            <textarea
              className="form-textarea"
              rows={2}
              placeholder="Notes or steps for this task..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
            />
          </div>

          <div className="responsive-grid-2">
            <div className="form-group">
              <label>Scheduled Date</label>
              <input
                type="date"
                className="form-input"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label>Start Time (Optional)</label>
              <input
                type="time"
                className="form-input"
                value={formData.startTime}
                onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Estimated Duration (min)</label>
              <input
                type="number"
                min="5"
                max="1440"
                className="form-input"
                value={formData.durationMinutes}
                onChange={(e) => setFormData({ ...formData, durationMinutes: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Category</label>
              <select
                className="form-select"
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              >
                {PLANNER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Priority</label>
              <select
                className="form-select"
                value={formData.priority}
                onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
              >
                {PLANNER_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Status</label>
              <select
                className="form-select"
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="responsive-grid-2">
            <div className="form-group">
              <label>Link Monthly Goal (Optional)</label>
              <select
                className="form-select"
                value={formData.monthlyGoal}
                onChange={(e) =>
                  setFormData({ ...formData, monthlyGoal: e.target.value, weeklyMilestone: '' })
                }
              >
                <option value="">None</option>
                {goals.map((g) => (
                  <option key={g._id} value={g._id}>{g.title}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Link Weekly Milestone (Optional)</label>
              <select
                className="form-select"
                value={formData.weeklyMilestone}
                disabled={!formData.monthlyGoal || availableMilestones.length === 0}
                onChange={(e) => setFormData({ ...formData, weeklyMilestone: e.target.value })}
              >
                <option value="">None</option>
                {availableMilestones.map((m) => (
                  <option key={m._id} value={m._id}>
                    W{m.weekNumber}: {m.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="planner-reminder-box">
            <label className="planner-reminder-toggle">
              <input
                type="checkbox"
                checked={formData.reminderEnabled}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    reminderEnabled: e.target.checked,
                    reminderTime: prev.reminderTime || prev.startTime || '09:00',
                  }))
                }
              />
              <Bell size={14} color="#10B981" />
              <span>Enable in-app reminder notification</span>
            </label>

            {formData.reminderEnabled && (
              <div className="responsive-grid-2" style={{ marginTop: '10px', alignItems: 'end' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Reminder Time ({formData.date})</label>
                  <input
                    type="time"
                    className="form-input"
                    value={formData.reminderTime}
                    onChange={(e) => setFormData({ ...formData, reminderTime: e.target.value })}
                    required
                  />
                </div>
                <div style={{ fontSize: '11px', color: '#64748B', paddingBottom: '6px' }}>
                  Timezone: <strong>{getBrowserTimeZone()}</strong>
                </div>
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : editingTask ? 'Update Task' : 'Save Task'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reschedule Modal */}
      <Modal
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule: ${rescheduleTarget?.title || ''}`}
      >
        <form onSubmit={handleRescheduleSubmit}>
          <div className="form-group">
            <label>New Date</label>
            <input
              type="date"
              className="form-input"
              value={rescheduleDate}
              onChange={(e) => setRescheduleDate(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>New Start Time (Optional)</label>
            <input
              type="time"
              className="form-input"
              value={rescheduleTime}
              onChange={(e) => setRescheduleTime(e.target.value)}
            />
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setRescheduleTarget(null)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Rescheduling...' : 'Confirm Reschedule'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
        title="Delete Task"
        message="Are you sure you want to delete this scheduled task?"
        confirmText="Delete"
        type="danger"
        loading={deleting}
      />
    </div>
  );
};

export default DailyTasksTab;
