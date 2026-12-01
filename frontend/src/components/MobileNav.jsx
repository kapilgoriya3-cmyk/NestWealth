import React, { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Wallet,
  CalendarDays,
  Target,
  User,
  Receipt,
  PieChart,
  BarChart3,
  CheckCircle2,
  X,
} from 'lucide-react';

const FINANCE_PATHS = ['/transactions', '/budgets', '/analytics', '/habits'];

const MobileNav = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [financeOpen, setFinanceOpen] = useState(false);

  const isFinanceActive = FINANCE_PATHS.some((p) => location.pathname.startsWith(p));
  const isProfileActive =
    location.pathname.startsWith('/settings') || location.pathname.startsWith('/admin');

  useEffect(() => {
    setFinanceOpen(false);
  }, [location.pathname]);

  const go = (path) => {
    setFinanceOpen(false);
    navigate(path);
  };

  return (
    <>
      {financeOpen && (
        <div
          className="mobile-sheet-backdrop"
          onClick={() => setFinanceOpen(false)}
          role="presentation"
        >
          <div
            className="mobile-finance-sheet"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Finance navigation menu"
          >
            <div className="mobile-finance-sheet-header">
              <span>Finance Modules</span>
              <button
                type="button"
                className="mobile-sheet-close"
                onClick={() => setFinanceOpen(false)}
                aria-label="Close Finance menu"
              >
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              className={`mobile-sheet-item ${location.pathname === '/transactions' ? 'active' : ''}`}
              onClick={() => go('/transactions')}
            >
              <Receipt size={16} color="#10B981" />
              <span>Income & Expenses</span>
            </button>

            <button
              type="button"
              className={`mobile-sheet-item ${location.pathname === '/budgets' ? 'active' : ''}`}
              onClick={() => go('/budgets')}
            >
              <PieChart size={16} color="#4389E8" />
              <span>Budgets</span>
            </button>

            <button
              type="button"
              className={`mobile-sheet-item ${location.pathname === '/analytics' ? 'active' : ''}`}
              onClick={() => go('/analytics')}
            >
              <BarChart3 size={16} color="#8B68EB" />
              <span>Wealth Analytics</span>
            </button>

            <button
              type="button"
              className={`mobile-sheet-item ${location.pathname === '/habits' ? 'active' : ''}`}
              onClick={() => go('/habits')}
            >
              <CheckCircle2 size={16} color="#34D399" />
              <span>Habit Tracker</span>
            </button>
          </div>
        </div>
      )}

      <nav className="mobile-nav-bar" aria-label="Mobile Navigation">
        <NavLink
          to="/"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
          end
        >
          <Home size={19} />
          <span>Home</span>
        </NavLink>

        <button
          type="button"
          className={`mobile-nav-item ${isFinanceActive || financeOpen ? 'active' : ''}`}
          onClick={() => setFinanceOpen((prev) => !prev)}
          aria-expanded={financeOpen}
          aria-label="Finance navigation"
        >
          <Wallet size={19} />
          <span>Finance</span>
        </button>

        <NavLink
          to="/planner"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        >
          <CalendarDays size={19} />
          <span>Planner</span>
        </NavLink>

        <NavLink
          to="/goals"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        >
          <Target size={19} />
          <span>Goals</span>
        </NavLink>

        <NavLink
          to="/settings"
          className={() => `mobile-nav-item ${isProfileActive ? 'active' : ''}`}
        >
          <User size={19} />
          <span>Profile</span>
        </NavLink>
      </nav>
    </>
  );
};

export default MobileNav;
