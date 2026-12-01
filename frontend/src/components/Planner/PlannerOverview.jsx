import React from 'react';
import {
  CheckCircle2,
  Clock,
  ListTodo,
  Target,
  CalendarClock,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { EmptyState, LoadingSpinner } from '../Common/EmptyState';
import { PRIORITY_STYLES } from './plannerHelpers';
import { formatDate } from '../../utils/formatters';

const PlannerOverview = ({
  overview,
  loading,
  onNavigateTab,
  onOpenNewTask,
  onOpenNewGoal,
}) => {
  if (loading && !overview) {
    return <LoadingSpinner text="Loading planner overview..." />;
  }

  const today = overview?.today || {
    totalTasks: 0,
    completedTasks: 0,
    pendingTasks: 0,
    skippedTasks: 0,
    completionPercentage: 0,
  };
  const weekly = overview?.weeklyOverview || {
    days: [],
    totalTasks: 0,
    completedTasks: 0,
    taskCompletionPercentage: 0,
    totalMilestones: 0,
    completedMilestones: 0,
    milestoneCompletionPercentage: 0,
  };
  const activeGoals = overview?.activeGoals || [];
  const deadlines = overview?.upcomingDeadlines || [];

  return (
    <div>
      {/* KPI Summary Cards */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-card-header">
            <span>Today's Tasks</span>
            <div className="stat-icon-wrapper tone-blue">
              <ListTodo size={16} />
            </div>
          </div>
          <div className="stat-amount">{today.totalTasks}</div>
          <div className="stat-trend positive">
            <span>
              {today.completedTasks} completed • {today.pendingTasks} pending
            </span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-header">
            <span>Daily Completion</span>
            <div className="stat-icon-wrapper tone-green">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div className="stat-amount">{today.completionPercentage}%</div>
          <div className="goal-progress-bar" style={{ margin: '6px 0 4px', height: '6px' }}>
            <div
              className="goal-progress-fill"
              style={{ width: `${today.completionPercentage}%` }}
            />
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-header">
            <span>Active Monthly Goals</span>
            <div className="stat-icon-wrapper tone-purple">
              <Target size={16} />
            </div>
          </div>
          <div className="stat-amount">{overview?.activeGoalsCount ?? 0}</div>
          <div className="stat-trend positive">
            <span>Avg Goal Progress: {overview?.monthlyGoalProgress ?? 0}%</span>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-card-header">
            <span>Weekly Completion</span>
            <div className="stat-icon-wrapper tone-green">
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="stat-amount">{weekly.taskCompletionPercentage}%</div>
          <div className="stat-trend positive">
            <span>
              {weekly.completedTasks}/{weekly.totalTasks} tasks • {weekly.completedMilestones}/
              {weekly.totalMilestones} milestones
            </span>
          </div>
        </div>
      </div>

      {/* Weekly Overview Chart & Active Goals */}
      <div className="panels-grid" style={{ marginBottom: '18px' }}>
        <div className="card-panel">
          <div className="panel-header">
            <h3 className="panel-title">Weekly Completion Overview</h3>
            <span style={{ fontSize: '11px', color: '#64748B', fontWeight: 600 }}>
              {weekly.weekStart} to {weekly.weekEnd}
            </span>
          </div>

          {weekly.days && weekly.days.some((d) => d.totalTasks > 0) ? (
            <div style={{ width: '100%', height: 225 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekly.days}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EBF1F6" />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: '#8997A6', fontSize: 11 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#8997A6', fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="completedTasks" name="Completed" fill="#10B981" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="pendingTasks" name="Pending" fill="#4389E8" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState
              message="No tasks scheduled for this week yet."
              actionText="Add Daily Task"
              onAction={onOpenNewTask}
            />
          )}
        </div>

        <div className="card-panel">
          <div className="panel-header">
            <h3 className="panel-title">Active Monthly Goals</h3>
            <button
              type="button"
              className="panel-link"
              style={{ background: 'none' }}
              onClick={() => onNavigateTab('goals')}
            >
              Manage Goals
            </button>
          </div>

          {activeGoals.length === 0 ? (
            <EmptyState
              message="No active monthly goals yet."
              actionText="Create Monthly Goal"
              onAction={onOpenNewGoal}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {activeGoals.map((goal) => (
                <div
                  key={goal._id}
                  style={{
                    padding: '12px',
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    backgroundColor: '#F8FAFC',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', gap: '8px' }}>
                    <span style={{ fontWeight: 700, fontSize: '13px', color: '#102A3D' }}>
                      {goal.title}
                    </span>
                    <span style={{ fontWeight: 700, fontSize: '12px', color: '#0AA779' }}>
                      {goal.progressPercentage}%
                    </span>
                  </div>
                  <div className="goal-progress-bar" style={{ marginBottom: '6px', height: '7px' }}>
                    <div
                      className="goal-progress-fill"
                      style={{ width: `${goal.progressPercentage}%` }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#64748B', flexWrap: 'wrap', gap: '6px' }}>
                    <span>
                      Tasks: {goal.completedLinkedTasks}/{goal.totalLinkedTasks}
                      {goal.hasMeasurableTarget
                        ? ` • Target: ${goal.currentValue}/${goal.targetValue} ${goal.unit}`
                        : ''}
                    </span>
                    <span>Due {formatDate(goal.targetDate)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Deadlines */}
      <div className="card-panel">
        <div className="panel-header">
          <h3 className="panel-title">Upcoming Deadlines (Next 14 Days)</h3>
          <button
            type="button"
            className="panel-link"
            style={{ background: 'none' }}
            onClick={() => onNavigateTab('calendar')}
          >
            Open Calendar
          </button>
        </div>

        {deadlines.length === 0 ? (
          <EmptyState message="No upcoming goal or milestone deadlines in the next 14 days." />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(260px, 100%), 1fr))', gap: '12px' }}>
            {deadlines.map((d) => {
              const prio = PRIORITY_STYLES[d.priority] || PRIORITY_STYLES.Medium;
              return (
                <div
                  key={`${d.type}-${d.id}`}
                  style={{
                    padding: '12px 14px',
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    backgroundColor: '#FFFFFF',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span className="planner-pill" style={{ backgroundColor: '#F1F5F9', color: '#334155' }}>
                      {d.type === 'goal' ? 'Monthly Goal' : 'Milestone'}
                    </span>
                    {d.priority && (
                      <span
                        className="planner-pill"
                        style={{ backgroundColor: prio.bg, color: prio.color }}
                      >
                        {d.priority}
                      </span>
                    )}
                  </div>
                  <div style={{ fontWeight: 700, fontSize: '13px', color: '#102A3D' }}>{d.title}</div>
                  {d.goalTitle && (
                    <div style={{ fontSize: '11px', color: '#64748B' }}>Goal: {d.goalTitle}</div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px', color: '#475569', marginTop: 'auto' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <CalendarClock size={13} color="#10B981" />
                      {formatDate(d.deadline)}
                    </span>
                    <span style={{ fontWeight: 600, color: '#0AA779' }}>{d.progressPercentage}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default PlannerOverview;
