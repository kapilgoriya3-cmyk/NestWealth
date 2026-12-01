import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  UserCheck,
  UserX,
  Users,
  Activity,
  MessageSquare,
  Trash2,
  Shield,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/Common/Toast';
import ConfirmModal from '../components/Common/ConfirmModal';
import { EmptyState, LoadingSpinner } from '../components/Common/EmptyState';
import { adminAPI, feedbackAPI } from '../services/api';
import { formatDate, formatCurrency } from '../utils/formatters';

const AdminPanel = () => {
  const { user, isAdmin, currency } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState('users'); // 'users', 'analytics', 'feedback'
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [users, setUsers] = useState([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [loading, setLoading] = useState(true);

  const [feedbackList, setFeedbackList] = useState([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);

  const [deleteTargetUser, setDeleteTargetUser] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [platformStats, setPlatformStats] = useState({
    totalUsers: 0,
    activeUsers: 0,
    inactiveUsers: 0,
    newUsersThisMonth: 0,
    activeRate: 0,
    totalTransactions: 0,
    txThisMonth: 0,
    openFeedbackCount: 0,
    platformVolume: 0,
  });

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params = { search: searchQuery, page: currentPage };
      if (statusFilter) params.status = statusFilter;
      const res = await adminAPI.getUsers(params);
      if (res.data?.users) {
        setUsers(res.data.users);
        setTotalUsers(res.data.totalUsers || 0);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error fetching admin users.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, statusFilter, currentPage, toast]);

  const fetchAnalytics = useCallback(async () => {
    try {
      const res = await adminAPI.getAnalytics();
      if (res.data?.data) {
        setPlatformStats(res.data.data);
      }
    } catch (err) {
      console.warn('Error fetching platform stats:', err.message);
    }
  }, []);

  const fetchFeedback = useCallback(async () => {
    try {
      setFeedbackLoading(true);
      const res = await feedbackAPI.getAll();
      setFeedbackList(res.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load feedback tickets.');
    } finally {
      setFeedbackLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (isAdmin) {
      fetchUsers();
      fetchAnalytics();
    }
  }, [isAdmin, fetchUsers, fetchAnalytics]);

  useEffect(() => {
    if (isAdmin && activeTab === 'feedback') {
      fetchFeedback();
    }
  }, [isAdmin, activeTab, fetchFeedback]);

  const toggleUserStatus = async (userToUpdate) => {
    const id = userToUpdate._id || userToUpdate.id;
    const newStatus = userToUpdate.status === 'Active' ? 'Inactive' : 'Active';
    const prevUsers = users;

    setUsers((prev) => prev.map((u) => ((u._id || u.id) === id ? { ...u, status: newStatus } : u)));

    try {
      const res = await adminAPI.updateStatus(id, newStatus);
      toast.success(res.data?.message || `User marked ${newStatus}.`);
      fetchAnalytics();
    } catch (err) {
      setUsers(prevUsers);
      toast.error(err.response?.data?.message || 'Failed to update user status.');
    }
  };

  const toggleUserRole = async (userToUpdate) => {
    const id = userToUpdate._id || userToUpdate.id;
    const newRole = userToUpdate.role === 'admin' ? 'user' : 'admin';
    const prevUsers = users;

    setUsers((prev) => prev.map((u) => ((u._id || u.id) === id ? { ...u, role: newRole } : u)));

    try {
      const res = await adminAPI.updateRole(id, newRole);
      toast.success(res.data?.message || `Role updated to ${newRole}.`);
    } catch (err) {
      setUsers(prevUsers);
      toast.error(err.response?.data?.message || 'Failed to update user role.');
    }
  };

  const confirmDeleteUser = async () => {
    if (!deleteTargetUser) return;
    const id = deleteTargetUser._id || deleteTargetUser.id;
    try {
      setDeleting(true);
      const res = await adminAPI.deleteUser(id);
      setUsers((prev) => prev.filter((u) => (u._id || u.id) !== id));
      toast.success(res.data?.message || 'User deleted.');
      setDeleteTargetUser(null);
      fetchAnalytics();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete user.');
    } finally {
      setDeleting(false);
    }
  };

  const handleFeedbackStatusChange = async (ticketId, newStatus) => {
    try {
      const res = await feedbackAPI.updateStatus(ticketId, newStatus);
      setFeedbackList((prev) =>
        prev.map((item) => (item._id === ticketId ? { ...item, status: newStatus } : item))
      );
      toast.success(res.data?.message || 'Ticket updated.');
      fetchAnalytics();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update ticket.');
    }
  };

  if (!isAdmin) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 20px' }}>
        <ShieldAlert size={48} color="#ED5B69" style={{ marginBottom: '16px' }} />
        <h2 style={{ fontSize: '20px', fontWeight: 800, marginBottom: '8px' }}>Access Denied</h2>
        <p style={{ color: '#718096', fontSize: '13px', maxWidth: '400px', margin: '0 auto 20px' }}>
          This page requires administrator privileges. You are currently logged in as a regular user ({user?.email}).
        </p>
      </div>
    );
  }

  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1);

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div className="page-header-info">
          <h2>Admin Panel</h2>
          <p>Manage users, monitor real platform metrics, and review support inquiries.</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-nav">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'users' ? 'active' : ''}`}
          onClick={() => setActiveTab('users')}
        >
          Users
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setActiveTab('analytics')}
        >
          Analytics
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'feedback' ? 'active' : ''}`}
          onClick={() => setActiveTab('feedback')}
        >
          Feedback {platformStats.openFeedbackCount > 0 ? `(${platformStats.openFeedbackCount})` : ''}
        </button>
      </div>

      {activeTab === 'users' && (
        <div className="card-panel">
          <div className="panel-header" style={{ marginBottom: '8px', flexWrap: 'wrap', gap: '10px' }}>
            <h3 className="panel-title">User Management</h3>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <select
                className="form-select"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ width: 'auto', height: '34px', fontSize: '12px', padding: '4px 10px' }}
                aria-label="Filter users by status"
              >
                <option value="">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
              <input
                type="text"
                className="admin-search-input"
                placeholder="⌕ Search users..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>

          <div style={{ fontSize: '11px', color: '#8190A0', marginBottom: '14px' }}>
            Matching Users: {totalUsers} • Page {currentPage} of {totalPages}
          </div>

          {loading ? (
            <LoadingSpinner text="Loading users..." />
          ) : users.length === 0 ? (
            <EmptyState message="No users match your search or filter criteria." />
          ) : (
            <div className="table-responsive">
              <table className="custom-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Joined On</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isActive = u.status === 'Active';
                    const isSelf = (u._id || u.id) === (user?._id || user?.id);
                    return (
                      <tr key={u._id || u.id}>
                        <td style={{ fontWeight: 650 }}>{u.name}</td>
                        <td style={{ color: '#4A5568' }}>{u.email}</td>
                        <td>
                          <span className={`badge-role ${u.role === 'admin' ? 'admin' : 'user'}`}>
                            {u.role}
                          </span>
                        </td>
                        <td>{formatDate(u.createdAt)}</td>
                        <td>
                          <span className={`status-badge ${isActive ? 'completed' : 'pending'}`}>
                            {u.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="action-btns" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="action-icon-btn"
                              onClick={() => toggleUserStatus(u)}
                              disabled={isSelf}
                              title={isSelf ? 'Cannot deactivate yourself' : `Set ${isActive ? 'Inactive' : 'Active'}`}
                              aria-label={`Toggle status for ${u.email}`}
                            >
                              {isActive ? <UserCheck size={15} color="#0AA779" /> : <UserX size={15} color="#ED5B69" />}
                            </button>
                            <button
                              type="button"
                              className="action-icon-btn"
                              onClick={() => toggleUserRole(u)}
                              disabled={isSelf}
                              title={isSelf ? 'Cannot change your own role' : `Switch role to ${u.role === 'admin' ? 'user' : 'admin'}`}
                              aria-label={`Toggle role for ${u.email}`}
                            >
                              <Shield size={14} color={u.role === 'admin' ? '#D97706' : '#64748B'} />
                            </button>
                            <button
                              type="button"
                              className="action-icon-btn delete"
                              onClick={() => setDeleteTargetUser(u)}
                              disabled={isSelf}
                              title={isSelf ? 'Cannot delete your own account here' : 'Delete user'}
                              aria-label={`Delete ${u.email}`}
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
          )}

          {/* Dynamic Pagination Controls */}
          {totalPages > 1 && (
            <div className="pagination-controls">
              <button
                type="button"
                className="page-num-btn"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
              >
                ‹
              </button>
              {pageNumbers.map((num) => (
                <button
                  type="button"
                  key={num}
                  className={`page-num-btn ${currentPage === num ? 'active' : ''}`}
                  onClick={() => setCurrentPage(num)}
                >
                  {num}
                </button>
              ))}
              <button
                type="button"
                className="page-num-btn"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next page"
              >
                ›
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'analytics' && (
        <div className="card-panel">
          <h3 className="panel-title" style={{ marginBottom: '16px' }}>
            Platform Overview
          </h3>
          <div className="stats-grid" style={{ marginBottom: 0 }}>
            <div className="stat-card">
              <div className="stat-card-header">
                <span>Total Users</span>
                <Users size={16} color="#4389E8" />
              </div>
              <div className="stat-amount">{platformStats.totalUsers}</div>
              <span className="stat-trend positive">+{platformStats.newUsersThisMonth} joined this month</span>
            </div>
            <div className="stat-card">
              <div className="stat-card-header">
                <span>Active Users</span>
                <UserCheck size={16} color="#0AA779" />
              </div>
              <div className="stat-amount">{platformStats.activeUsers}</div>
              <span className="stat-trend positive">
                {platformStats.activeRate}% active ({platformStats.inactiveUsers} inactive)
              </span>
            </div>
            <div className="stat-card">
              <div className="stat-card-header">
                <span>Transactions Logged</span>
                <Activity size={16} color="#8B68EB" />
              </div>
              <div className="stat-amount">{platformStats.totalTransactions}</div>
              <span className="stat-trend positive">{platformStats.txThisMonth} logged this month</span>
            </div>
            <div className="stat-card">
              <div className="stat-card-header">
                <span>Platform Volume</span>
                <Wallet size={16} color="#10B981" />
              </div>
              <div className="stat-amount">{formatCurrency(platformStats.platformVolume, currency)}</div>
              <span className="stat-trend positive">Cumulative ledger volume</span>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'feedback' && (
        <div className="card-panel">
          <div className="panel-header" style={{ marginBottom: '14px' }}>
            <h3 className="panel-title">User Feedback & Support Inquiries</h3>
            <span style={{ fontSize: '12px', color: '#64748B' }}>
              {feedbackList.length} total ticket(s)
            </span>
          </div>

          {feedbackLoading ? (
            <LoadingSpinner text="Loading feedback tickets..." />
          ) : feedbackList.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '36px 20px' }}>
              <MessageSquare size={36} color="#A0AEC0" style={{ marginBottom: '10px' }} />
              <p style={{ fontSize: '12.5px', color: '#718096' }}>
                No support inquiries or feedback tickets submitted yet.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {feedbackList.map((item) => (
                <div
                  key={item._id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: '10px',
                    border: '1px solid #E2E8F0',
                    backgroundColor: '#F8FAFC',
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '16px',
                    flexWrap: 'wrap',
                    alignItems: 'flex-start',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 'min(240px, 100%)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                      <strong style={{ fontSize: '13.5px', color: '#172B4D' }}>{item.subject}</strong>
                      <span className="badge-role user">{item.type}</span>
                    </div>
                    <p style={{ fontSize: '12.5px', color: '#475569', marginBottom: '6px' }}>{item.message}</p>
                    <div style={{ fontSize: '11px', color: '#64748B' }}>
                      From: {item.user?.name || 'User'} ({item.user?.email || 'N/A'}) • {formatDate(item.createdAt)}
                    </div>
                  </div>

                  <div>
                    <select
                      className="form-select"
                      value={item.status}
                      onChange={(e) => handleFeedbackStatusChange(item._id, e.target.value)}
                      style={{ height: '34px', fontSize: '12px', minWidth: '120px' }}
                      aria-label={`Status for ${item.subject}`}
                    >
                      <option value="Open">Open</option>
                      <option value="Reviewed">Reviewed</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        isOpen={Boolean(deleteTargetUser)}
        onClose={() => setDeleteTargetUser(null)}
        onConfirm={confirmDeleteUser}
        title="Delete User Account"
        message={`Permanently delete ${deleteTargetUser?.name} (${deleteTargetUser?.email}) and all their records?`}
        confirmText="Delete User"
        type="danger"
        loading={deleting}
      />
    </div>
  );
};

export default AdminPanel;
