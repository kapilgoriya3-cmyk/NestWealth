import React, { useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Circle,
  CalendarClock,
  Clock,
  Plus,
} from 'lucide-react';
import Modal from '../Common/Modal';
import { EmptyState, LoadingSpinner } from '../Common/EmptyState';
import { useToast } from '../Common/Toast';
import { plannerAPI } from '../../services/api';
import {
  PRIORITY_STYLES,
  getLocalDateKey,
  shiftDateKey,
} from './plannerHelpers';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const getMonthGridRange = (anchorKey) => {
  const [y, m] = anchorKey.split('-').map(Number);
  const firstOfMonth = new Date(Date.UTC(y, m - 1, 1));
  const lastOfMonth = new Date(Date.UTC(y, m, 0));

  const startDay = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
  const offsetToMonday = startDay === 0 ? -6 : 1 - startDay;
  const gridStart = shiftDateKey(firstOfMonth.toISOString().slice(0, 10), offsetToMonday);

  const endDay = lastOfMonth.getUTCDay();
  const offsetToSunday = endDay === 0 ? 0 : 7 - endDay;
  const gridEnd = shiftDateKey(lastOfMonth.toISOString().slice(0, 10), offsetToSunday);

  const days = [];
  let cur = gridStart;
  while (cur <= gridEnd) {
    days.push(cur);
    cur = shiftDateKey(cur, 1);
  }
  return { startDate: gridStart, endDate: gridEnd, days, monthIndex: m - 1, year: y };
};

const getWeekRange = (anchorKey) => {
  const [y, m, d] = anchorKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const offsetToMonday = day === 0 ? -6 : 1 - day;
  const start = shiftDateKey(anchorKey, offsetToMonday);
  const days = Array.from({ length: 7 }, (_, i) => shiftDateKey(start, i));
  return { startDate: days[0], endDate: days[6], days };
};

const PlannerCalendarTab = ({ selectedDate, onDateChange, onOpenDailyTasks, onDataChanged }) => {
  const toast = useToast();

  const [viewMode, setViewMode] = useState('month'); // 'day' | 'week' | 'month'
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const range =
    viewMode === 'day'
      ? { startDate: selectedDate, endDate: selectedDate, days: [selectedDate] }
      : viewMode === 'week'
      ? getWeekRange(selectedDate)
      : getMonthGridRange(selectedDate);

  const fetchRangeTasks = useCallback(async () => {
    try {
      setLoading(true);
      const res = await plannerAPI.getTasks({
        startDate: range.startDate,
        endDate: range.endDate,
      });
      setTasks(res.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load calendar tasks.');
    } finally {
      setLoading(false);
    }
  }, [range.startDate, range.endDate, toast]);

  useEffect(() => {
    fetchRangeTasks();
  }, [fetchRangeTasks]);

  const tasksByDate = tasks.reduce((acc, t) => {
    if (!acc[t.dateKey]) acc[t.dateKey] = [];
    acc[t.dateKey].push(t);
    return acc;
  }, {});

  const handleNavigate = (direction) => {
    if (viewMode === 'day') {
      onDateChange(shiftDateKey(selectedDate, direction));
    } else if (viewMode === 'week') {
      onDateChange(shiftDateKey(selectedDate, direction * 7));
    } else {
      const [y, m] = selectedDate.split('-').map(Number);
      const next = new Date(Date.UTC(y, m - 1 + direction, 1));
      onDateChange(next.toISOString().slice(0, 10));
    }
  };

  const handleToggleStatus = async (task) => {
    try {
      const nextStatus = task.status === 'Completed' ? 'Pending' : 'Completed';
      await plannerAPI.updateTaskStatus(task._id, nextStatus);
      await fetchRangeTasks();
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update task.');
    }
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate) return;
    try {
      setSubmitting(true);
      const res = await plannerAPI.rescheduleTask(rescheduleTarget._id, { date: rescheduleDate });
      toast.success(res.data?.message || 'Task rescheduled.');
      setRescheduleTarget(null);
      onDateChange(rescheduleDate);
      await fetchRangeTasks();
      onDataChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reschedule task.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedDayTasks = tasksByDate[selectedDate] || [];
  const monthLabel = new Date(`${selectedDate}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  return (
    <div>
      {/* Calendar Header */}
      <div className="card-panel planner-calendar-toolbar">
        <div className="planner-calendar-nav">
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 10px' }}
            onClick={() => handleNavigate(-1)}
            aria-label="Previous period"
          >
            <ChevronLeft size={16} />
          </button>
          <strong className="planner-calendar-label">
            {viewMode === 'day' ? selectedDate : viewMode === 'week' ? `${range.startDate} → ${range.endDate}` : monthLabel}
          </strong>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: '6px 10px' }}
            onClick={() => handleNavigate(1)}
            aria-label="Next period"
          >
            <ChevronRight size={16} />
          </button>
          <button
            type="button"
            className="btn-ghost"
            style={{ padding: '6px 10px', fontSize: '12px' }}
            onClick={() => onDateChange(getLocalDateKey())}
          >
            Today
          </button>
        </div>

        <div className="tabs-nav" style={{ marginBottom: 0 }}>
          {['day', 'week', 'month'].map((mode) => (
            <button
              key={mode}
              type="button"
              className={`tab-btn ${viewMode === mode ? 'active' : ''}`}
              onClick={() => setViewMode(mode)}
              style={{ textTransform: 'capitalize' }}
            >
              {mode === 'day' ? 'Daily' : mode === 'week' ? 'Weekly' : 'Monthly'}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingSpinner text="Loading calendar..." />
      ) : (
        <div className="planner-split-grid">
          {/* Calendar Grid / View */}
          <div className="card-panel">
            {viewMode === 'month' && (
              <>
                <div className="planner-calendar-grid" style={{ marginBottom: '6px' }}>
                  {WEEKDAYS.map((wd) => (
                    <div
                      key={wd}
                      style={{
                        textAlign: 'center',
                        fontSize: '11px',
                        fontWeight: 700,
                        color: '#64748B',
                        padding: '4px 0',
                      }}
                    >
                      {wd}
                    </div>
                  ))}
                </div>
                <div className="planner-calendar-grid">
                  {range.days.map((dk) => {
                    const dayMonth = Number(dk.slice(5, 7)) - 1;
                    const isCurrentMonth = dayMonth === range.monthIndex;
                    const dayNum = Number(dk.slice(8, 10));
                    const dayTasks = tasksByDate[dk] || [];
                    const isSelected = dk === selectedDate;
                    const isToday = dk === getLocalDateKey();

                    return (
                      <button
                        type="button"
                        key={dk}
                        onClick={() => onDateChange(dk)}
                        className={`planner-calendar-cell ${isSelected ? 'selected' : ''} ${
                          !isCurrentMonth ? 'muted' : ''
                        }`}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                          <span
                            style={{
                              fontSize: '11.5px',
                              fontWeight: isToday || isSelected ? 800 : 600,
                              color: isToday ? '#10B981' : undefined,
                            }}
                          >
                            {dayNum}
                          </span>
                          {dayTasks.length > 0 && (
                            <span
                              style={{
                                fontSize: '10px',
                                fontWeight: 700,
                                backgroundColor: '#102A3D',
                                color: '#FFFFFF',
                                borderRadius: '999px',
                                padding: '0 6px',
                              }}
                            >
                              {dayTasks.length}
                            </span>
                          )}
                        </div>
                        {dayTasks.slice(0, 2).map((t) => (
                          <div
                            key={t._id}
                            style={{
                              fontSize: '10px',
                              padding: '1px 4px',
                              borderRadius: '4px',
                              backgroundColor: t.status === 'Completed' ? '#D1FAE5' : '#E0F2FE',
                              color: t.status === 'Completed' ? '#065F46' : '#075985',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              width: '100%',
                            }}
                          >
                            {t.title}
                          </div>
                        ))}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {viewMode === 'week' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {range.days.map((dk, idx) => {
                  const dayTasks = tasksByDate[dk] || [];
                  const isSelected = dk === selectedDate;
                  return (
                    <div
                      key={dk}
                      onClick={() => onDateChange(dk)}
                      style={{
                        padding: '12px',
                        borderRadius: '8px',
                        border: isSelected ? '1.5px solid #10B981' : '1px solid #E2E8F0',
                        backgroundColor: isSelected ? '#ECFDF5' : '#FFFFFF',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: dayTasks.length ? '8px' : 0 }}>
                        <strong style={{ fontSize: '13px', color: '#102A3D' }}>
                          {WEEKDAYS[idx]} • {dk}
                        </strong>
                        <span style={{ fontSize: '11.5px', color: '#64748B' }}>
                          {dayTasks.length} task(s)
                        </span>
                      </div>
                      {dayTasks.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {dayTasks.map((t) => (
                            <span
                              key={t._id}
                              className="planner-pill"
                              style={{
                                backgroundColor: t.status === 'Completed' ? '#D1FAE5' : '#F1F5F9',
                                color: t.status === 'Completed' ? '#065F46' : '#1E293B',
                              }}
                            >
                              {t.title}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {viewMode === 'day' && (
              <div>
                <h4 style={{ fontSize: '14px', fontWeight: 700, color: '#102A3D', marginBottom: '10px' }}>
                  Schedule for {selectedDate}
                </h4>
                {selectedDayTasks.length === 0 ? (
                  <EmptyState
                    message="No tasks scheduled for this date."
                    actionText="Add Task on This Date"
                    onAction={onOpenDailyTasks}
                  />
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {selectedDayTasks.map((t) => (
                      <div
                        key={t._id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '10px',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '13px', color: '#102A3D' }}>
                            {t.title}
                          </div>
                          <div style={{ fontSize: '11px', color: '#64748B' }}>
                            {t.startTime || 'Anytime'} • {t.durationMinutes} min • {t.status}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Selected Date Inspector Panel */}
          <div className="card-panel">
            <div className="panel-header" style={{ marginBottom: '12px' }}>
              <h3 className="panel-title">Tasks on {selectedDate}</h3>
              <button
                type="button"
                className="btn-primary"
                style={{ padding: '5px 10px', fontSize: '11.5px' }}
                onClick={onOpenDailyTasks}
              >
                <Plus size={13} />
                <span>Manage</span>
              </button>
            </div>

            {selectedDayTasks.length === 0 ? (
              <EmptyState message="No tasks scheduled for the selected date." />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {selectedDayTasks.map((task) => {
                  const isDone = task.status === 'Completed';
                  const prio = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.Medium;
                  return (
                    <div
                      key={task._id}
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        border: '1px solid #E2E8F0',
                        backgroundColor: isDone ? '#F8FAFC' : '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(task)}
                          style={{ background: 'none', color: isDone ? '#10B981' : '#94A3B8' }}
                          aria-label={`Toggle ${task.title}`}
                        >
                          {isDone ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                        </button>
                        <div>
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: '12.5px',
                              textDecoration: isDone ? 'line-through' : 'none',
                              color: isDone ? '#64748B' : '#102A3D',
                            }}
                          >
                            {task.title}
                          </div>
                          <div style={{ display: 'flex', gap: '6px', marginTop: '3px', alignItems: 'center' }}>
                            <span className="planner-pill" style={{ backgroundColor: prio.bg, color: prio.color }}>
                              {task.priority}
                            </span>
                            <span style={{ fontSize: '11px', color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                              <Clock size={10} />
                              {task.durationMinutes}m
                            </span>
                          </div>
                        </div>
                      </div>

                      {!isDone && (
                        <button
                          type="button"
                          className="action-icon-btn"
                          title="Reschedule"
                          aria-label={`Reschedule ${task.title}`}
                          onClick={() => {
                            setRescheduleTarget(task);
                            setRescheduleDate(shiftDateKey(task.dateKey, 1));
                          }}
                        >
                          <CalendarClock size={14} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Calendar Reschedule Modal */}
      <Modal
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title={`Reschedule: ${rescheduleTarget?.title || ''}`}
      >
        <form onSubmit={handleRescheduleSubmit}>
          <div className="form-group">
            <label>Move to Date</label>
            <input
              type="date"
              className="form-input"
              value={rescheduleDate}
              onChange={(e) => setRescheduleDate(e.target.value)}
              required
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn-secondary" onClick={() => setRescheduleTarget(null)}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={submitting}>
              {submitting ? 'Moving...' : 'Reschedule'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default PlannerCalendarTab;
