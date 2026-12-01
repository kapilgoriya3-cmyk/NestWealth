import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Utensils,
  Car,
  Home,
  Zap,
  Film,
  MoreHorizontal,
  Search,
  RotateCcw,
  Download,
} from 'lucide-react';
import TransactionTable from '../components/TransactionTable';
import Modal from '../components/Common/Modal';
import ConfirmModal from '../components/Common/ConfirmModal';
import { EmptyState, LoadingSpinner } from '../components/Common/EmptyState';
import { useToast } from '../components/Common/Toast';
import { useAuth } from '../context/AuthContext';
import { transactionsAPI } from '../services/api';
import { getCurrencySymbol } from '../utils/formatters';

const categoryIcons = [
  { name: 'Food & Dining', icon: <Utensils size={18} />, color: '#ED5B69', bg: '#FFF0F1' },
  { name: 'Transport', icon: <Car size={18} />, color: '#4389E8', bg: '#EDF4FF' },
  { name: 'Rent', icon: <Home size={18} />, color: '#8B68EB', bg: '#F2EFFF' },
  { name: 'Utilities', icon: <Zap size={18} />, color: '#E8A332', bg: '#FFF3DD' },
  { name: 'Entertainment', icon: <Film size={18} />, color: '#8B68EB', bg: '#F0EDFF' },
  { name: 'Others', icon: <MoreHorizontal size={18} />, color: '#0AA779', bg: '#E4F8F1' },
];

const IncomeExpenses = () => {
  const toast = useToast();
  const { currency } = useAuth();
  const currencySymbol = getCurrencySymbol(currency);

  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([
    'Job',
    'Food & Dining',
    'Transport',
    'Rent',
    'Utilities',
    'Entertainment',
    'Education',
    'Online Work',
    'Investment',
    'Savings',
    'Others',
  ]);
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [deleteTargetId, setDeleteTargetId] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    type: 'income',
    source: '',
    category: 'Job',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  const buildFilterParams = useCallback(() => {
    const params = {};
    if (activeTab !== 'all') params.type = activeTab;
    if (selectedCategory !== 'all') params.category = selectedCategory;
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    if (searchQuery.trim()) params.search = searchQuery.trim();
    return params;
  }, [activeTab, selectedCategory, startDate, endDate, searchQuery]);

  const fetchCategories = useCallback(async () => {
    try {
      const res = await transactionsAPI.getCategories();
      if (res.data?.data && res.data.data.length > 0) {
        setCategories(res.data.data);
      }
    } catch (err) {
      console.warn('Could not load categories:', err.message);
    }
  }, []);

  const fetchTransactions = useCallback(async () => {
    try {
      setLoading(true);
      const res = await transactionsAPI.getAll(buildFilterParams());
      setTransactions(res.data?.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load transactions.');
      setTransactions([]);
    } finally {
      setLoading(false);
    }
  }, [buildFilterParams, toast]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const handleClearFilters = () => {
    setActiveTab('all');
    setSearchQuery('');
    setSelectedCategory('all');
    setStartDate('');
    setEndDate('');
  };

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const res = await transactionsAPI.exportCsv(buildFilterParams());
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `nestwealth-transactions-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success('Transactions exported to CSV.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to export transactions.');
    } finally {
      setExporting(false);
    }
  };

  const openAddModal = (type = 'income') => {
    setEditingTx(null);
    setFormData({
      type,
      source: '',
      category: type === 'income' ? 'Job' : 'Food & Dining',
      amount: '',
      date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (tx) => {
    setEditingTx(tx);
    setFormData({
      type: tx.type || 'income',
      source: tx.source || '',
      category: tx.category || 'Others',
      amount: tx.amount || '',
      date: tx.date ? new Date(tx.date).toISOString().split('T')[0] : '',
      notes: tx.notes || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      if (editingTx) {
        const id = editingTx._id || editingTx.id;
        const res = await transactionsAPI.update(id, formData);
        const updated = res.data?.data || { ...editingTx, ...formData };
        setTransactions((prev) =>
          prev.map((t) => ((t._id || t.id) === id ? updated : t))
        );
        toast.success(res.data?.message || 'Transaction updated.');
      } else {
        const res = await transactionsAPI.create(formData);
        const created = res.data?.data;
        if (created) {
          setTransactions((prev) => [created, ...prev]);
        } else {
          await fetchTransactions();
        }
        toast.success(res.data?.message || 'Transaction added.');
      }

      fetchCategories();
      window.dispatchEvent(new CustomEvent('nestwealth:transaction-updated'));
      setIsModalOpen(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error saving transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTargetId) return;
    try {
      setDeleting(true);
      await transactionsAPI.delete(deleteTargetId);
      setTransactions((prev) => prev.filter((t) => (t._id || t.id) !== deleteTargetId));
      window.dispatchEvent(new CustomEvent('nestwealth:transaction-updated'));
      toast.success('Transaction deleted.');
      setDeleteTargetId(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Error deleting transaction.');
    } finally {
      setDeleting(false);
    }
  };

  const handleCategoryBadgeClick = (catName) => {
    if (selectedCategory === catName) {
      setSelectedCategory('all');
    } else {
      setSelectedCategory(catName);
    }
  };

  const hasActiveFilters = searchQuery || selectedCategory !== 'all' || startDate || endDate || activeTab !== 'all';

  return (
    <div>
      {/* Page Header */}
      <div className="page-header">
        <div className="page-header-info">
          <h2>Income & Expenses</h2>
          <p>Manage, filter, and export your financial transactions.</p>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleExportCsv}
            disabled={exporting || transactions.length === 0}
          >
            <Download size={15} />
            <span>{exporting ? 'Exporting...' : 'Export CSV'}</span>
          </button>
          <button type="button" className="btn-primary" onClick={() => openAddModal('income')}>
            <Plus size={16} />
            <span>Add Transaction</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-nav">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'all' ? 'active' : ''}`}
          onClick={() => setActiveTab('all')}
        >
          All Transactions
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'income' ? 'active' : ''}`}
          onClick={() => setActiveTab('income')}
        >
          Income
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'expense' ? 'active' : ''}`}
          onClick={() => setActiveTab('expense')}
        >
          Expenses
        </button>
      </div>

      {/* Filter, Search & Date Controls Bar */}
      <div className="card-panel filter-toolbar">
        <div className="filter-search-box">
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#94A3B8',
            }}
          />
          <input
            type="text"
            className="form-input"
            placeholder="Search transactions by title, category, notes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ paddingLeft: '34px', height: '38px', fontSize: '12px' }}
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearchQuery('')}
              style={{
                position: 'absolute',
                right: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                fontSize: '13px',
              }}
              title="Clear search"
            >
              ✕
            </button>
          )}
        </div>

        <div className="filter-controls-group">
          <div className="filter-category-select">
            <select
              className="form-select"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              style={{ height: '38px', fontSize: '12px' }}
              title="Filter by Category"
              aria-label="Filter by Category"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-date-range">
            <input
              type="date"
              className="form-input filter-date-input"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              title="Start Date"
              aria-label="Start Date"
            />
            <span style={{ fontSize: '11px', color: '#94A3B8' }}>to</span>
            <input
              type="date"
              className="form-input filter-date-input"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              title="End Date"
              aria-label="End Date"
            />
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              className="btn-secondary"
              onClick={handleClearFilters}
              style={{
                height: '38px',
                padding: '0 12px',
                fontSize: '11.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '5px',
              }}
              title="Reset all filters"
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Transactions Table */}
      {loading ? (
        <LoadingSpinner text="Fetching transactions from database..." />
      ) : transactions.length === 0 ? (
        <EmptyState
          message={
            hasActiveFilters
              ? 'No transactions found matching your active filters or search criteria.'
              : `No ${activeTab === 'all' ? '' : activeTab + ' '}transactions recorded yet.`
          }
          actionText={hasActiveFilters ? 'Clear Filters' : 'Add First Transaction'}
          onAction={
            hasActiveFilters
              ? handleClearFilters
              : () => openAddModal(activeTab === 'expense' ? 'expense' : 'income')
          }
        />
      ) : (
        <TransactionTable
          transactions={transactions}
          onEdit={openEditModal}
          onDelete={(id) => setDeleteTargetId(id)}
        />
      )}

      {/* Expense Categories Card */}
      <div className="category-badges-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
          <h3>Expense Categories</h3>
          {selectedCategory !== 'all' && (
            <span style={{ fontSize: '11px', color: '#10B981', fontWeight: 600 }}>
              Filtered: {selectedCategory} (click again to clear)
            </span>
          )}
        </div>
        <div className="category-badges-grid">
          {categoryIcons.map((cat) => {
            const isSelected = selectedCategory.toLowerCase() === cat.name.toLowerCase();
            return (
              <div
                key={cat.name}
                className="category-badge-item"
                onClick={() => handleCategoryBadgeClick(cat.name)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleCategoryBadgeClick(cat.name);
                  }
                }}
                style={{
                  cursor: 'pointer',
                  padding: '6px',
                  borderRadius: '10px',
                  backgroundColor: isSelected ? '#F0FDF4' : 'transparent',
                  border: isSelected ? '1px solid #10B981' : '1px solid transparent',
                  transition: 'all 0.2s',
                }}
                title={`Filter by ${cat.name}`}
              >
                <div
                  className="category-badge-icon"
                  style={{ backgroundColor: cat.bg, color: cat.color }}
                >
                  {cat.icon}
                </div>
                <span style={{ fontWeight: isSelected ? 700 : 500, color: isSelected ? '#10B981' : '#65768A' }}>
                  {cat.name}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Transaction Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingTx ? 'Edit Transaction' : 'Add Transaction'}
      >
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Type</label>
            <select
              className="form-select"
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
            >
              <option value="income">Income (+)</option>
              <option value="expense">Expense (-)</option>
            </select>
          </div>

          <div className="form-group">
            <label>Source / Description</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Salary, Groceries, Client Project"
              value={formData.source}
              onChange={(e) => setFormData({ ...formData, source: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Category</label>
            <input
              type="text"
              list="category-suggestions"
              className="form-input"
              placeholder="e.g. Job, Food & Dining, Rent"
              value={formData.category}
              onChange={(e) => setFormData({ ...formData, category: e.target.value })}
              required
            />
            <datalist id="category-suggestions">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div className="form-group">
            <label>Amount ({currencySymbol})</label>
            <input
              type="number"
              min="0.01"
              step="any"
              className="form-input"
              placeholder="0.00"
              value={formData.amount}
              onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Date</label>
            <input
              type="date"
              className="form-input"
              value={formData.date}
              onChange={(e) => setFormData({ ...formData, date: e.target.value })}
              required
            />
          </div>

          <div className="form-group">
            <label>Notes (Optional)</label>
            <textarea
              className="form-textarea"
              rows={2}
              placeholder="Add optional notes..."
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            />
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
              {submitting ? 'Saving...' : editingTx ? 'Update Transaction' : 'Save Transaction'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        isOpen={Boolean(deleteTargetId)}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
        title="Delete Transaction"
        message="Are you sure you want to permanently delete this transaction?"
        confirmText="Delete"
        type="danger"
        loading={deleting}
      />
    </div>
  );
};

export default IncomeExpenses;
