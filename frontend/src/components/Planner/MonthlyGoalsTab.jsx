import React, { useState } from 'react';
import {
  Plus,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Pencil,
  Trash2,
  Target,
  CheckCircle2,
  Calendar,
  Bell,
} from 'lucide-react';
import Modal from '../Common/Modal';
import ConfirmModal from '../Common/ConfirmModal';
import { EmptyState, LoadingSpinner } from '../Common/EmptyState';
import { useToast } from '../Common/Toast';
import { plannerAPI } from '../../services/api';
import { formatDate } from '../../utils/formatters';
import {
  PLANNER_CATEGORIES,
  PLANNER_PRIORITIES,
  GOAL_STATUSES,
  PRIORITY_STYLES,
  CATEGORY_COLORS,
  getBrowserTimeZone,
  getLocalDateKey,
  shiftDateKey,
} from './plannerHelpers';

const MonthlyGoalsTab = ({ goals = [], loading, onDataChanged }) => {
  const toast = useToast();

  const [expandedGoalId, setExpandedGoalId] = useState(null);
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Plan review state (only saved when user confirms)
  const [suggestedPlan, setSuggestedPlan] = useState(null);

  // Milestone modal
  const [milestoneModalOpen, setMilestoneModalOpen] = useState(false);
  const [milestoneGoalId, setMilestoneGoalId] = useState(null);
  const [editingMilestone, setEditingMilestone] = useState(null);
  const [milestoneForm, setMilestoneForm] = useState({
    title: '',
    description: '',
    weekNumber: 1,
    startDate: getLocalDateKey(),
    deadline: shiftDateKey(getLocalDateKey(), 6),
    reminderEnabled: false,
    reminderDate: shiftDateKey(getLocalDateKey(), 6),
    reminderTime: '09:00',
  });

  // Measurable progress update modal
  const [measureTargetGoal, setMeasureTargetGoal] = useState(null);
  const [measureValue, setMeasureValue] = useState('0');

  // Delete confirmations
  const [deleteGoalId, setDeleteGoalId] = useState(null);
  const [deleteMilestoneId, setDeleteMilestoneId] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [goalForm, setGoalForm] = useState({
    title: '',
    description: '',
    category: 'Learning',
    startDate: getLocalDateKey(),
    targetDate: shiftDateKey(getLocalDateKey(), 29),
    priority: 'Medium',
    targetValue: '',
    currentValue: 0,
    unit: '',
    status: 'In Progress',
    reminderEnabled: false,
    reminderDate: shiftDateKey(getLocalDateKey(), 29),
    reminderTime: '09:00',
  });

  const openAddGoal = () => {
    setEditingGoal(null);
    setSuggestedPlan(null);
    const defaultTarget = shiftDateKey(getLocalDateKey(), 29);
    setGoalForm({
      title: '',
      description: '',
      category: 'Learning',
      startDate: getLocalDateKey(),
      targetDate: defaultTarget,
      priority: 'Medium',
      targetValue: '',
      currentValue: 0,
      unit: '',
      status: 'In Progress',
      reminderEnabled: false,
      reminderDate: defaultTarget,
      reminderTime: '09:00',
    });
    setGoalModalOpen(true);
  };

  const openEditGoal = (goal) => {
    setEditingGoal(goal);
    setSuggestedPlan(null);
    const targetIso = goal.targetDate ? new Date(goal.targetDate).toISOString().slice(0, 10) : getLocalDateKey();
    setGoalForm({
      title: goal.title || '',
      description: goal.description || '',
      category: goal.category || 'Personal',
      startDate: goal.startDate ? new Date(goal.startDate).toISOString().slice(0, 10) : getLocalDateKey(),
      targetDate: targetIso,
      priority: goal.priority || 'Medium',
      targetValue: goal.targetValue ?? '',
      currentValue: goal.currentValue ?? 0,
      unit: goal.unit || '',
      status: goal.status || 'In Progress',
      reminderEnabled: Boolean(goal.reminderEnabled),
      reminderDate: goal.reminderDate || targetIso,
      reminderTime: goal.reminderTime || '09:00',
    });
    setGoalModalOpen(true);
  };

  const handleGeneratePlan = async () => {
    if (!goalForm.title.trim()) {
      toast.error('Enter a goal title first to generate a plan.');
      return;
    }

    try {
      setGenerating(true);
      const res = await plannerAPI.generatePlan({
        title: goalForm.title,
        description: goalForm.description,
        category: goalForm.category,
        startDate: goalForm.startDate,
        targetDate: goalForm.targetDate,
        priority: goalForm.priority,
      });
      if (res.data?.data) {
        setSuggestedPlan(res.data.data);
        toast.info('Suggested plan generated. Review and edit items below before saving.');
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to generate plan.');
    } finally {
      setGenerating(false);
    }
  };

  const updateSuggestedMilestone = (idx, field, value) => {
    setSuggestedPlan((prev) => {
      if (!prev) return prev;
      const milestones = prev.milestones.map((m, i) => (i === idx ? { ...m, [field]: value } : m));
      return { ...prev, milestones };
    });
  };

  const removeSuggestedMilestone = (idx) => {
    setSuggestedPlan((prev) => {
      if (!prev) return prev;
      const removedWeek = prev.milestones[idx]?.weekNumber;
      return {
        ...prev,
        milestones: prev.milestones.filter((_, i) => i !== idx),
        tasks: prev.tasks.filter((t) => t.weekNumber !== removedWeek),
      };
    });
  };

  const addSuggestedMilestone = () => {
    setSuggestedPlan((prev) => {
      if (!prev) return prev;
      const nextWeek = prev.milestones.reduce((max, m) => Math.max(max, m.weekNumber || 0), 0) + 1;
      return {
        ...prev,
        milestones: [
          ...prev.milestones,
          {
            weekNumber: nextWeek,
            title: `Week ${nextWeek}: New Milestone`,
            description: '',
            startDate: goalForm.startDate,
            deadline: goalForm.targetDate,
          },
        ],
      };
    });
  };

  const updateSuggestedTask = (idx, field, value) => {
    setSuggestedPlan((prev) => {
      if (!prev) return prev;
      const tasks = prev.tasks.map((t, i) => (i === idx ? { ...t, [field]: value } : t));
      return { ...prev, tasks };
    });
  };

  const removeSuggestedTask = (idx) => {
    setSuggestedPlan((prev) => {
      if (!prev) return prev;
      return { ...prev, tasks: prev.tasks.filter((_, i) => i !== idx) };
    });
  };

  const addSuggestedTask = () => {
    setSuggestedPlan((prev) => {
      if (!prev) return prev;
      const defaultWeek = prev.milestones[0]?.weekNumber || 1;
      return {
        ...prev,
        tasks: [
          ...prev.tasks,
          {
            weekNumber: defaultWeek,
            title: '',
            date: goalForm.startDate,
            durationMinutes: 30,
            priority: goalForm.priority,
            category: goalForm.category,
          },
        ],
      };
    });
  };

  const handleGoalSubmit = async (e) => {
    e.preventDefault();
    if (!goalForm.title.trim()) {
      toast.error('Goal title is required.');
      return;
    }

    const payload = {
      title: goalForm.title.trim(),
      description: goalForm.description.trim(),
      category: goalForm.category,
      startDate: goalForm.startDate,
      targetDate: goalForm.targetDate,
      priority: goalForm.priority,
      targetValue: goalForm.targetValue === '' ? null : Number(goalForm.targetValue),
      currentValue: Number(goalForm.currentValue) || 0,
      unit: goalForm.unit.trim(),
      status: goalForm.status,
      reminderEnabled: Boolean(goalForm.reminderEnabled),
      reminderDate: goalForm.reminderEnabled ? (goalForm.reminderDate || goalForm.targetDate) : '',
      reminderTime: goalForm.reminderEnabled ? (goalForm.reminderTime || '09:00') : '',
      reminderTimezone: getBrowserTimeZone(),
    };

    try {
      setSubmitting(true);
      if (editingGoal) {
        const res = await plannerAPI.updateGoal(editingGoal._id, payload);
        toast.success(res.data?.message || 'Monthly goal updated.');
      } else {
        if (suggestedPlan) {
          payload.milestones = suggestedPlan.milestones.filter((m) => m.title.trim());
          payload.tasks = suggestedPlan.tasks.filter((t) => t.title.trim());
        }
        const res = await plannerAPI.createGoal(payload);
        toast.success(res.data?.message || 'Monthly goal created.');
      }
      setGoalModalOpen(false);
      setSuggestedPlan(null);
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save monthly goal.');
    } finally {
      setSubmitting(false);
    }
  };

  const openAddMilestone = (goal) => {
    setMilestoneGoalId(goal._id);
    setEditingMilestone(null);
    const nextWeek = (goal.milestones?.length || 0) + 1;
    const defaultDeadline = goal.targetDate ? new Date(goal.targetDate).toISOString().slice(0, 10) : getLocalDateKey();
    setMilestoneForm({
      title: `Week ${nextWeek}: `,
      description: '',
      weekNumber: nextWeek,
      startDate: goal.startDate ? new Date(goal.startDate).toISOString().slice(0, 10) : getLocalDateKey(),
      deadline: defaultDeadline,
      reminderEnabled: false,
      reminderDate: defaultDeadline,
      reminderTime: '09:00',
    });
    setMilestoneModalOpen(true);
  };

  const openEditMilestone = (goalId, milestone) => {
    setMilestoneGoalId(goalId);
    setEditingMilestone(milestone);
    const deadlineIso = milestone.deadline ? new Date(milestone.deadline).toISOString().slice(0, 10) : getLocalDateKey();
    setMilestoneForm({
      title: milestone.title || '',
      description: milestone.description || '',
      weekNumber: milestone.weekNumber || 1,
      startDate: milestone.startDate ? new Date(milestone.startDate).toISOString().slice(0, 10) : getLocalDateKey(),
      deadline: deadlineIso,
      reminderEnabled: Boolean(milestone.reminderEnabled),
      reminderDate: milestone.reminderDate || deadlineIso,
      reminderTime: milestone.reminderTime || '09:00',
    });
    setMilestoneModalOpen(true);
  };

  const handleMilestoneSubmit = async (e) => {
    e.preventDefault();
    const payload = {
      ...milestoneForm,
      reminderEnabled: Boolean(milestoneForm.reminderEnabled),
      reminderDate: milestoneForm.reminderEnabled
        ? milestoneForm.reminderDate || milestoneForm.deadline
        : '',
      reminderTime: milestoneForm.reminderEnabled ? milestoneForm.reminderTime || '09:00' : '',
      reminderTimezone: getBrowserTimeZone(),
    };
    try {
      setSubmitting(true);
      if (editingMilestone) {
        await plannerAPI.updateMilestone(editingMilestone._id, payload);
        toast.success('Weekly milestone updated.');
      } else {
        await plannerAPI.createMilestone(milestoneGoalId, payload);
        toast.success('Weekly milestone added.');
      }
      setMilestoneModalOpen(false);
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save milestone.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMeasureSubmit = async (e) => {
    e.preventDefault();
    if (!measureTargetGoal) return;
    const val = parseFloat(measureValue);
    if (!Number.isFinite(val) || val < 0) {
      toast.error('Please enter a valid non-negative number.');
      return;
    }

    try {
      setSubmitting(true);
      await plannerAPI.updateGoal(measureTargetGoal._id, { currentValue: val });
      toast.success('Measurable progress updated.');
      setMeasureTargetGoal(null);
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update progress.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDeleteGoal = async () => {
    if (!deleteGoalId) return;
    try {
      setDeleting(true);
      await plannerAPI.deleteGoal(deleteGoalId);
      toast.success('Monthly goal deleted.');
      setDeleteGoalId(null);
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete goal.');
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteMilestone = async () => {
    if (!deleteMilestoneId) return;
    try {
      setDeleting(true);
      await plannerAPI.deleteMilestone(deleteMilestoneId);
      toast.success('Weekly milestone deleted.');
      setDeleteMilestoneId(null);
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete milestone.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <div className="page-header" style={{ marginBottom: '16px' }}>
        <div className="page-header-info">
          <h3 style={{ fontSize: '16px', fontWeight: 700, color: '#102A3D' }}>
            Monthly Goals & Weekly Milestones
          </h3>
          <p style={{ fontSize: '12px', color: '#64748B' }}>
            Create goals manually or generate a rule-based weekly/daily breakdown to review before saving.
          </p>
        </div>

        <button type="button" className="btn-primary" onClick={openAddGoal}>
          <Plus size={15} />
          <span>New Monthly Goal</span>
        </button>
      </div>

      {loading && goals.length === 0 ? (
        <LoadingSpinner text="Loading monthly goals..." />
      ) : goals.length === 0 ? (
        <EmptyState
          message="No monthly goals yet. Create one manually or use Generate Plan."
          actionText="Create Monthly Goal"
          onAction={openAddGoal}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {goals.map((goal) => {
            const isExpanded = expandedGoalId === goal._id;
            const prio = PRIORITY_STYLES[goal.priority] || PRIORITY_STYLES.Medium;
            const cat = CATEGORY_COLORS[goal.category] || CATEGORY_COLORS.Other;
            const milestones = goal.milestones || [];

            return (
              <div key={goal._id} className="card-panel" style={{ padding: '18px 20px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '14px', flexWrap: 'wrap' }}>
                  <div style={{ flex: 1, minWidth: 'min(240px, 100%)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                      <Target size={17} color="#10B981" />
                      <h4 style={{ fontSize: '15.5px', fontWeight: 750, color: '#102A3D' }}>{goal.title}</h4>
                      <span className="planner-pill" style={{ backgroundColor: cat.bg, color: cat.color }}>
                        {goal.category}
                      </span>
                      <span className="planner-pill" style={{ backgroundColor: prio.bg, color: prio.color }}>
                        {goal.priority}
                      </span>
                      <span className="planner-pill" style={{ backgroundColor: '#F1F5F9', color: '#334155' }}>
                        {goal.status}
                      </span>
                    </div>

                    {goal.description && (
                      <p style={{ fontSize: '12.5px', color: '#64748B', marginBottom: '8px' }}>
                        {goal.description}
                      </p>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '11.5px', color: '#64748B', flexWrap: 'wrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Calendar size={12} />
                        {formatDate(goal.startDate)} → {formatDate(goal.targetDate)}
                      </span>
                      <span>
                        Milestones: {goal.completedMilestones}/{goal.totalMilestones}
                      </span>
                      {goal.reminderEnabled && (
                        <span
                          className="planner-pill"
                          style={{
                            backgroundColor:
                              goal.status === 'Completed'
                                ? '#F1F5F9'
                                : goal.reminderSentAt
                                ? '#ECFDF5'
                                : '#FFFBEB',
                            color:
                              goal.status === 'Completed'
                                ? '#64748B'
                                : goal.reminderSentAt
                                ? '#047857'
                                : '#B45309',
                          }}
                          title={`Triggers on ${goal.reminderDate || formatDate(goal.targetDate)} at ${
                            goal.reminderTime || '09:00'
                          } (${goal.reminderTimezone || 'UTC'})`}
                        >
                          <Bell size={11} />
                          {goal.reminderDate || formatDate(goal.targetDate)} {goal.reminderTime || '09:00'} •{' '}
                          {goal.status === 'Completed'
                            ? 'Completed'
                            : goal.reminderSentAt
                            ? 'Notified'
                            : 'Reminder On'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {goal.hasMeasurableTarget && (
                      <button
                        type="button"
                        className="btn-ghost"
                        style={{ padding: '5px 10px', fontSize: '11.5px' }}
                        onClick={() => {
                          setMeasureTargetGoal(goal);
                          setMeasureValue(String(goal.currentValue ?? 0));
                        }}
                      >
                        Update Measurable
                      </button>
                    )}
                    <button
                      type="button"
                      className="action-icon-btn"
                      onClick={() => openEditGoal(goal)}
                      title="Edit Goal"
                      aria-label={`Edit ${goal.title}`}
                    >
                      <Pencil size={14} />
                    </button>
                    <button
                      type="button"
                      className="action-icon-btn delete"
                      onClick={() => setDeleteGoalId(goal._id)}
                      title="Delete Goal"
                      aria-label={`Delete ${goal.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: '5px 10px', fontSize: '11.5px' }}
                      onClick={() => setExpandedGoalId(isExpanded ? null : goal._id)}
                    >
                      {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      <span>Milestones ({milestones.length})</span>
                    </button>
                  </div>
                </div>

                {/* Progress Bars: Clearly Distinguish Task Completion vs Measurable Progress */}
                <div
                  className={goal.hasMeasurableTarget && goal.totalLinkedTasks > 0 ? 'responsive-grid-2' : ''}
                  style={{
                    marginTop: '14px',
                    display: 'grid',
                    gap: '14px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', marginBottom: '4px' }}>
                      <span style={{ fontWeight: 600, color: '#334155' }}>
                        Linked Task Progress ({goal.completedLinkedTasks}/{goal.totalLinkedTasks} tasks)
                      </span>
                      <span style={{ fontWeight: 700, color: '#0AA779' }}>
                        {goal.taskProgressPercentage ?? 0}%
                      </span>
                    </div>
                    <div className="goal-progress-bar" style={{ height: '7px', margin: 0 }}>
                      <div
                        className="goal-progress-fill"
                        style={{ width: `${goal.taskProgressPercentage ?? 0}%` }}
                      />
                    </div>
                  </div>

                  {goal.hasMeasurableTarget && (
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', marginBottom: '4px' }}>
                        <span style={{ fontWeight: 600, color: '#334155' }}>
                          Measurable Progress ({goal.currentValue} / {goal.targetValue} {goal.unit})
                        </span>
                        <span style={{ fontWeight: 700, color: '#4389E8' }}>
                          {goal.measurableProgressPercentage}%
                        </span>
                      </div>
                      <div className="goal-progress-bar" style={{ height: '7px', margin: 0 }}>
                        <div
                          className="goal-progress-fill"
                          style={{
                            width: `${goal.measurableProgressPercentage}%`,
                            backgroundColor: '#4389E8',
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Weekly Milestones Drawer */}
                {isExpanded && (
                  <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #E2E8F0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <h5 style={{ fontSize: '13px', fontWeight: 700, color: '#102A3D' }}>
                        Weekly Milestones
                      </h5>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: '5px 10px', fontSize: '11.5px' }}
                        onClick={() => openAddMilestone(goal)}
                      >
                        <Plus size={13} />
                        <span>Add Milestone</span>
                      </button>
                    </div>

                    {milestones.length === 0 ? (
                      <p style={{ fontSize: '12px', color: '#64748B' }}>
                        No weekly milestones added for this goal yet.
                      </p>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(250px, 100%), 1fr))', gap: '10px' }}>
                        {milestones.map((m) => (
                          <div
                            key={m._id}
                            style={{
                              padding: '12px',
                              borderRadius: '8px',
                              border: '1px solid #E2E8F0',
                              backgroundColor: '#F8FAFC',
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '6px', marginBottom: '4px' }}>
                              <div style={{ fontWeight: 700, fontSize: '12.5px', color: '#102A3D' }}>
                                {m.isCompleted && (
                                  <CheckCircle2
                                    size={13}
                                    color="#10B981"
                                    style={{ display: 'inline', marginRight: '4px', verticalAlign: '-2px' }}
                                  />
                                )}
                                {m.title}
                              </div>
                              <div style={{ display: 'flex', gap: '4px' }}>
                                <button
                                  type="button"
                                  className="action-icon-btn"
                                  onClick={() => openEditMilestone(goal._id, m)}
                                  aria-label={`Edit milestone ${m.title}`}
                                >
                                  <Pencil size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="action-icon-btn delete"
                                  onClick={() => setDeleteMilestoneId(m._id)}
                                  aria-label={`Delete milestone ${m.title}`}
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>

                            {m.description && (
                              <p style={{ fontSize: '11.5px', color: '#64748B', marginBottom: '6px' }}>
                                {m.description}
                              </p>
                            )}

                            <div style={{ fontSize: '11px', color: '#64748B', marginBottom: '6px' }}>
                              {formatDate(m.startDate)} → {formatDate(m.deadline)} • {m.completedTasks}/{m.totalTasks} tasks ({m.progressPercentage}%)
                            </div>
                            {m.reminderEnabled && (
                              <div style={{ marginBottom: '6px' }}>
                                <span
                                  className="planner-pill"
                                  style={{
                                    backgroundColor: m.reminderSentAt ? '#ECFDF5' : '#FFFBEB',
                                    color: m.reminderSentAt ? '#047857' : '#B45309',
                                  }}
                                >
                                  <Bell size={10} />
                                  {m.reminderDate || formatDate(m.deadline)} {m.reminderTime || '09:00'} •{' '}
                                  {m.reminderSentAt ? 'Notified' : 'Reminder On'}
                                </span>
                              </div>
                            )}

                            <div className="goal-progress-bar" style={{ height: '6px', margin: 0 }}>
                              <div
                                className="goal-progress-fill"
                                style={{ width: `${m.progressPercentage}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Monthly Goal + Generate Plan Modal */}
      <Modal
        isOpen={goalModalOpen}
        onClose={() => setGoalModalOpen(false)}
        title={editingGoal ? 'Edit Monthly Goal' : 'Create Monthly Goal'}
      >
        <form onSubmit={handleGoalSubmit}>
          <div className="form-group">
            <label>Goal Title</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Learn JavaScript in 30 days"
              value={goalForm.title}
              onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea
              className="form-textarea"
              rows={2}
              placeholder="What does success look like for this goal?"
              value={goalForm.description}
              onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })}
            />
          </div>

          <div className="responsive-grid-2">
            <div className="form-group">
              <label>Category</label>
              <select
                className="form-select"
                value={goalForm.category}
                onChange={(e) => setGoalForm({ ...goalForm, category: e.target.value })}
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
                value={goalForm.priority}
                onChange={(e) => setGoalForm({ ...goalForm, priority: e.target.value })}
              >
                {PLANNER_PRIORITIES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label>Start Date</label>
              <input
                type="date"
                className="form-input"
                value={goalForm.startDate}
                onChange={(e) => setGoalForm({ ...goalForm, startDate: e.target.value })}
                required
              />
            </div>

            <div className="form-group">
              <label>Target Date</label>
              <input
                type="date"
                className="form-input"
                value={goalForm.targetDate}
                onChange={(e) => setGoalForm({ ...goalForm, targetDate: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="responsive-grid-3">
            <div className="form-group">
              <label>Measurable Target (Opt.)</label>
              <input
                type="number"
                min="1"
                step="any"
                className="form-input"
                placeholder="e.g. 20"
                value={goalForm.targetValue}
                onChange={(e) => setGoalForm({ ...goalForm, targetValue: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Current Value</label>
              <input
                type="number"
                min="0"
                step="any"
                className="form-input"
                value={goalForm.currentValue}
                onChange={(e) => setGoalForm({ ...goalForm, currentValue: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Unit (Opt.)</label>
              <input
                type="text"
                className="form-input"
                placeholder="lessons / hrs"
                value={goalForm.unit}
                onChange={(e) => setGoalForm({ ...goalForm, unit: e.target.value })}
              />
            </div>
          </div>

          {editingGoal && (
            <div className="form-group">
              <label>Status</label>
              <select
                className="form-select"
                value={goalForm.status}
                onChange={(e) => setGoalForm({ ...goalForm, status: e.target.value })}
              >
                {GOAL_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          )}

          {/* Generate Plan Button for New Goals */}
          {!editingGoal && (
            <div style={{ marginTop: '6px', marginBottom: '12px' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleGeneratePlan}
                disabled={generating}
                style={{ width: '100%', justifyContent: 'center', gap: '8px' }}
              >
                <Sparkles size={15} color="#10B981" />
                <span>{generating ? 'Generating Plan...' : 'Generate Plan (Rule-Based Breakdown)'}</span>
              </button>
            </div>
          )}

          {/* User-Reviewable Suggested Plan Editor */}
          {!editingGoal && suggestedPlan && (
            <div
              style={{
                border: '1px solid #A7F3D0',
                backgroundColor: '#ECFDF5',
                borderRadius: '10px',
                padding: '12px',
                marginBottom: '14px',
                maxHeight: '300px',
                overflowY: 'auto',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 700, color: '#065F46', marginBottom: '8px' }}>
                Review & Edit Suggested Plan (not saved until you click Save)
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <strong style={{ fontSize: '11.5px', color: '#047857' }}>
                  Weekly Milestones ({suggestedPlan.milestones.length})
                </strong>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '2px 8px', fontSize: '11px' }}
                  onClick={addSuggestedMilestone}
                >
                  + Add Milestone
                </button>
              </div>

              {suggestedPlan.milestones.map((m, idx) => (
                <div key={idx} className="planner-suggest-milestone-row">
                  <input
                    type="text"
                    className="form-input"
                    value={m.title}
                    onChange={(e) => updateSuggestedMilestone(idx, 'title', e.target.value)}
                    style={{ fontSize: '11.5px', padding: '5px 8px' }}
                  />
                  <input
                    type="date"
                    className="form-input"
                    value={m.deadline}
                    onChange={(e) => updateSuggestedMilestone(idx, 'deadline', e.target.value)}
                    style={{ fontSize: '11px', padding: '5px 6px' }}
                  />
                  <button
                    type="button"
                    className="action-icon-btn delete"
                    onClick={() => removeSuggestedMilestone(idx)}
                    aria-label="Remove suggested milestone"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', marginBottom: '6px' }}>
                <strong style={{ fontSize: '11.5px', color: '#047857' }}>
                  Suggested Daily Tasks ({suggestedPlan.tasks.length})
                </strong>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ padding: '2px 8px', fontSize: '11px' }}
                  onClick={addSuggestedTask}
                >
                  + Add Task
                </button>
              </div>

              {suggestedPlan.tasks.map((t, idx) => (
                <div
                  key={idx}
                  className="planner-suggest-task-row"
                >
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Task title"
                    value={t.title}
                    onChange={(e) => updateSuggestedTask(idx, 'title', e.target.value)}
                    style={{ fontSize: '11.5px', padding: '5px 8px' }}
                  />
                  <input
                    type="date"
                    className="form-input"
                    value={t.date}
                    onChange={(e) => updateSuggestedTask(idx, 'date', e.target.value)}
                    style={{ fontSize: '11px', padding: '5px 6px' }}
                  />
                  <input
                    type="number"
                    min="5"
                    max="1440"
                    className="form-input"
                    value={t.durationMinutes}
                    onChange={(e) => updateSuggestedTask(idx, 'durationMinutes', parseInt(e.target.value, 10) || 30)}
                    title="Duration (minutes)"
                    style={{ fontSize: '11px', padding: '5px 6px' }}
                  />
                  <button
                    type="button"
                    className="action-icon-btn delete"
                    onClick={() => removeSuggestedTask(idx)}
                    aria-label="Remove suggested task"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="planner-reminder-box">
            <label className="planner-reminder-toggle">
              <input
                type="checkbox"
                checked={goalForm.reminderEnabled}
                onChange={(e) =>
                  setGoalForm((prev) => ({
                    ...prev,
                    reminderEnabled: e.target.checked,
                    reminderDate: prev.reminderDate || prev.targetDate,
                    reminderTime: prev.reminderTime || '09:00',
                  }))
                }
              />
              <Bell size={14} color="#10B981" />
              <span>Enable monthly goal reminder notification</span>
            </label>

            {goalForm.reminderEnabled && (
              <div className="responsive-grid-2" style={{ marginTop: '10px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Reminder Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={goalForm.reminderDate}
                    onChange={(e) => setGoalForm({ ...goalForm, reminderDate: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Reminder Time ({getBrowserTimeZone()})</label>
                  <input
                    type="time"
                    className="form-input"
                    value={goalForm.reminderTime}
                    onChange={(e) => setGoalForm({ ...goalForm, reminderTime: e.target.value })}
                    required
                  />
                </div>
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setGoalModalOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting
                ? 'Saving...'
                : editingGoal
                ? 'Update Goal'
                : suggestedPlan
                ? 'Save Goal & Plan'
                : 'Create Goal'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Milestone Modal */}
      <Modal
        isOpen={milestoneModalOpen}
        onClose={() => setMilestoneModalOpen(false)}
        title={editingMilestone ? 'Edit Weekly Milestone' : 'Add Weekly Milestone'}
      >
        <form onSubmit={handleMilestoneSubmit}>
          <div className="form-group">
            <label>Milestone Title</label>
            <input
              type="text"
              className="form-input"
              value={milestoneForm.title}
              onChange={(e) => setMilestoneForm({ ...milestoneForm, title: e.target.value })}
              required
            />
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea
              className="form-textarea"
              rows={2}
              value={milestoneForm.description}
              onChange={(e) => setMilestoneForm({ ...milestoneForm, description: e.target.value })}
            />
          </div>
          <div className="responsive-milestone-row">
            <div className="form-group">
              <label>Week #</label>
              <input
                type="number"
                min="1"
                className="form-input"
                value={milestoneForm.weekNumber}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, weekNumber: parseInt(e.target.value, 10) || 1 })}
              />
            </div>
            <div className="form-group">
              <label>Start Date</label>
              <input
                type="date"
                className="form-input"
                value={milestoneForm.startDate}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, startDate: e.target.value })}
                required
              />
            </div>
            <div className="form-group">
              <label>Deadline</label>
              <input
                type="date"
                className="form-input"
                value={milestoneForm.deadline}
                onChange={(e) => setMilestoneForm({ ...milestoneForm, deadline: e.target.value })}
                required
              />
            </div>
          </div>
          <div className="planner-reminder-box">
            <label className="planner-reminder-toggle">
              <input
                type="checkbox"
                checked={milestoneForm.reminderEnabled}
                onChange={(e) =>
                  setMilestoneForm((prev) => ({
                    ...prev,
                    reminderEnabled: e.target.checked,
                    reminderDate: prev.reminderDate || prev.deadline,
                    reminderTime: prev.reminderTime || '09:00',
                  }))
                }
              />
              <Bell size={14} color="#10B981" />
              <span>Enable milestone reminder notification</span>
            </label>

            {milestoneForm.reminderEnabled && (
              <div className="responsive-grid-2" style={{ marginTop: '10px' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Reminder Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={milestoneForm.reminderDate}
                    onChange={(e) =>
                      setMilestoneForm({ ...milestoneForm, reminderDate: e.target.value })
                    }
                    required
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label>Reminder Time ({getBrowserTimeZone()})</label>
                  <input
                    type="time"
                    className="form-input"
                    value={milestoneForm.reminderTime}
                    onChange={(e) =>
                      setMilestoneForm({ ...milestoneForm, reminderTime: e.target.value })
                    }
                    required
                  />
                </div>
              </div>
            )}
          </div>

          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={() => setMilestoneModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Milestone'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Measurable Progress Update Modal */}
      <Modal
        isOpen={Boolean(measureTargetGoal)}
        onClose={() => setMeasureTargetGoal(null)}
        title={`Update Progress: ${measureTargetGoal?.title || ''}`}
      >
        <form onSubmit={handleMeasureSubmit}>
          <div className="form-group">
            <label>
              Completed ({measureTargetGoal?.unit || 'units'}) out of {measureTargetGoal?.targetValue}
            </label>
            <input
              type="number"
              min="0"
              step="any"
              className="form-input"
              value={measureValue}
              onChange={(e) => setMeasureValue(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={() => setMeasureTargetGoal(null)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Updating...' : 'Save Progress'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteGoalId)}
        onClose={() => setDeleteGoalId(null)}
        onConfirm={confirmDeleteGoal}
        title="Delete Monthly Goal"
        message="Delete this monthly goal and its weekly milestones? Linked daily tasks will be unlinked."
        confirmText="Delete Goal"
        type="danger"
        loading={deleting}
      />

      <ConfirmModal
        isOpen={Boolean(deleteMilestoneId)}
        onClose={() => setDeleteMilestoneId(null)}
        onConfirm={confirmDeleteMilestone}
        title="Delete Weekly Milestone"
        message="Delete this weekly milestone? Linked tasks will remain in your daily schedule."
        confirmText="Delete"
        type="danger"
        loading={deleting}
      />
    </div>
  );
};

export default MonthlyGoalsTab;
