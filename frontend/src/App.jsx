import React, { Suspense, lazy, useState, useEffect, Component } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { WifiOff, RefreshCw } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { ToastProvider } from './components/Common/Toast';
import Sidebar from './components/Sidebar';
import Navbar from './components/Navbar';
import MobileNav from './components/MobileNav';
import { LoadingSpinner } from './components/Common/EmptyState';
import BotanicalBackdrop from './components/Common/BotanicalBackdrop';

// Lazy-loaded pages for route-level code splitting
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const IncomeExpenses = lazy(() => import('./pages/IncomeExpenses'));
const HabitTracker = lazy(() => import('./pages/HabitTracker'));
const SavingsGoals = lazy(() => import('./pages/SavingsGoals'));
const WealthAnalytics = lazy(() => import('./pages/WealthAnalytics'));
const Budgets = lazy(() => import('./pages/Budgets'));
const MyPlanner = lazy(() => import('./pages/MyPlanner'));
const Notifications = lazy(() => import('./pages/Notifications'));
const AdminPanel = lazy(() => import('./pages/AdminPanel'));
const Settings = lazy(() => import('./pages/Settings'));

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="card-panel offline-fallback-card">
          <WifiOff size={28} color="#D97706" />
          <h3>Unable to load this page</h3>
          <p>
            You may be offline or an updated version of NestWealth was deployed. Retry once connected.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={15} />
            <span>Reload Page</span>
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const useOnlineStatus = () => {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
};

const AppLayout = () => {
  const { isAuthenticated, offlineAuthPending, loading, refreshUser, logout } = useAuth();
  const isOnline = useOnlineStatus();
  const [retrying, setRetrying] = useState(false);

  if (loading) {
    return (
      <div
        style={{
          display: 'flex',
          height: '100vh',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'var(--main-bg, #FAF9F4)',
        }}
      >
        <LoadingSpinner text="Loading NestWealth..." />
      </div>
    );
  }

  if (!isAuthenticated && offlineAuthPending) {
    const handleRetry = async () => {
      setRetrying(true);
      await refreshUser();
      setRetrying(false);
    };

    return (
      <div className="offline-session-screen">
        <BotanicalBackdrop variant="auth" />
        <div className="card-panel offline-fallback-card">
          <WifiOff size={32} color="#10B981" />
          <h3>Connection Unavailable</h3>
          <p>
            Your saved session is preserved safely, but NestWealth needs an internet connection to verify your account before loading financial data.
          </p>
          <div style={{ display: 'flex', gap: '10px', width: '100%', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={handleRetry}
              disabled={retrying}
            >
              <RefreshCw size={15} />
              <span>{retrying ? 'Checking...' : 'Retry Connection'}</span>
            </button>
            <button
              type="button"
              className="btn-secondary"
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={logout}
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="app-container">
      <Sidebar />
      <div className="main-content">
        <BotanicalBackdrop variant="app" />
        <Navbar />
        {!isOnline && (
          <div className="offline-banner" role="status">
            <WifiOff size={15} />
            <span>
              You are offline. Financial changes and notifications require an active connection.
            </span>
          </div>
        )}
        <main>
          <RouteErrorBoundary>
            <Suspense fallback={<LoadingSpinner text="Loading page..." />}>
              <Outlet />
            </Suspense>
          </RouteErrorBoundary>
        </main>
      </div>
      <MobileNav />
    </div>
  );
};

const AdminRoute = ({ children }) => {
  const { isAdmin, loading } = useAuth();
  if (loading) return null;
  if (!isAdmin) {
    return <Navigate to="/" replace />;
  }
  return children;
};

const PublicRoute = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return null;
  return isAuthenticated ? <Navigate to="/" replace /> : children;
};

function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <NotificationProvider>
          <BrowserRouter>
          <Suspense
            fallback={
              <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center' }}>
                <LoadingSpinner text="Loading NestWealth..." />
              </div>
            }
          >
            <Routes>
              {/* Public Auth Routes */}
              <Route
                path="/login"
                element={
                  <PublicRoute>
                    <Login />
                  </PublicRoute>
                }
              />
              <Route
                path="/register"
                element={
                  <PublicRoute>
                    <Register />
                  </PublicRoute>
                }
              />

              {/* Protected Application Routes */}
              <Route element={<AppLayout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/transactions" element={<IncomeExpenses />} />
                <Route path="/habits" element={<HabitTracker />} />
                <Route path="/goals" element={<SavingsGoals />} />
                <Route path="/analytics" element={<WealthAnalytics />} />
                <Route path="/budgets" element={<Budgets />} />
                <Route path="/planner" element={<MyPlanner />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route
                  path="/admin"
                  element={
                    <AdminRoute>
                      <AdminPanel />
                    </AdminRoute>
                  }
                />
                <Route path="/settings" element={<Settings />} />
              </Route>

              {/* Fallback */}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
        </NotificationProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
