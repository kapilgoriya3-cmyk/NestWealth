import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutGrid, ListTodo, Target, CalendarDays } from 'lucide-react';
import PlannerOverview from '../components/Planner/PlannerOverview';
import DailyTasksTab from '../components/Planner/DailyTasksTab';
import MonthlyGoalsTab from '../components/Planner/MonthlyGoalsTab';
import PlannerCalendarTab from '../components/Planner/PlannerCalendarTab';
import { useToast } from '../components/Common/Toast';
import { plannerAPI } from '../services/api';
import { getLocalDateKey } from '../components/Planner/plannerHelpers';

const VALID_TABS = ['overview', 'tasks', 'goals', 'calendar'];
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const MyPlanner = () => {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const dateParam = searchParams.get('date');

  const [activeTab, setActiveTabState] = useState(() =>
    VALID_TABS.includes(tabParam) ? tabParam : 'overview'
  );
  const [selectedDate, setSelectedDate] = useState(() =>
    dateParam && DATE_KEY_PATTERN.test(dateParam) ? dateParam : getLocalDateKey()
  );

  const [overview, setOverview] = useState(null);
  const [goals, setGoals] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (tabParam && VALID_TABS.includes(tabParam)) {
      setActiveTabState(tabParam);
    }
    if (dateParam && DATE_KEY_PATTERN.test(dateParam)) {
      setSelectedDate(dateParam);
    }
  }, [tabParam, dateParam]);

  const setActiveTab = (nextTab) => {
    setActiveTabState(nextTab);
    setSearchParams(nextTab === 'overview' ? {} : { tab: nextTab }, { replace: true });
  };

  const fetchPlannerState = useCallback(async () => {
    try {
      setLoading(true);
      const todayKey = getLocalDateKey();
      const [overviewRes, goalsRes] = await Promise.all([
        plannerAPI.getOverview({ date: todayKey }),
        plannerAPI.getGoals(),
      ]);
      setOverview(overviewRes.data?.data || null);
      setGoals(goalsRes.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load planner data.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchPlannerState();
  }, [fetchPlannerState]);

  return (
    <div>
      <div className="page-header">
        <div className="page-header-info">
          <h2>My Planner</h2>
          <p>Organize your daily tasks, monthly goals, weekly milestones, and schedule.</p>
        </div>
      </div>

      {/* 4 Planner Tabs */}
      <div className="tabs-nav">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <LayoutGrid size={14} />
          <span>Overview</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'tasks' ? 'active' : ''}`}
          onClick={() => setActiveTab('tasks')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <ListTodo size={14} />
          <span>Daily Tasks</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'goals' ? 'active' : ''}`}
          onClick={() => setActiveTab('goals')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <Target size={14} />
          <span>Monthly Goals</span>
        </button>

        <button
          type="button"
          className={`tab-btn ${activeTab === 'calendar' ? 'active' : ''}`}
          onClick={() => setActiveTab('calendar')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <CalendarDays size={14} />
          <span>Calendar</span>
        </button>
      </div>

      {activeTab === 'overview' && (
        <PlannerOverview
          overview={overview}
          loading={loading}
          onNavigateTab={setActiveTab}
          onOpenNewTask={() => setActiveTab('tasks')}
          onOpenNewGoal={() => setActiveTab('goals')}
        />
      )}

      {activeTab === 'tasks' && (
        <DailyTasksTab
          goals={goals}
          selectedDate={selectedDate}
          onDateChange={setSelectedDate}
          onDataChanged={fetchPlannerState}
        />
      )}

      {activeTab === 'goals' && (
        <MonthlyGoalsTab
          goals={goals}
          loading={loading}
          onDataChanged={fetchPlannerState}
        />
      )}

      {activeTab === 'calendar' && (
        <PlannerCalendarTab
          selectedDate={selectedDate}
          onDateChange={setSelectedDate}
          onOpenDailyTasks={() => setActiveTab('tasks')}
          onDataChanged={fetchPlannerState}
        />
      )}
    </div>
  );
};

export default MyPlanner;
