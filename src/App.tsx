import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryDonut, CumulativeSpendChart } from './components/Charts';
import { SavingsPlanner } from './components/SavingsPlanner';
import {
  CATEGORIES,
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  createDefaultGoals,
  createSampleTransactions,
} from './data/categories';
import type {
  AnalysisWindow,
  CategoryId,
  CurrencyCode,
  SavingsGoal,
  Transaction,
  TransactionType,
} from './types';
import {
  computeAnalytics,
  exportTransactionsCsv,
  formatDateShort,
  formatMoney,
  formatTimeShort,
  nowLocalInputValue,
  parseTransactionsCsv,
} from './utils/analytics';

const STORAGE_KEYS = {
  tx: 'ledgerflow_transactions_v1',
  goals: 'ledgerflow_goals_v1',
  currency: 'ledgerflow_currency_v1',
};

type ActiveTab = 'overview' | 'planner' | 'ledger';

export function App() {
  const [transactions, setTransactions] = useState<Transaction[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.tx);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback to sample
    }
    return createSampleTransactions();
  });

  const [goals, setGoals] = useState<SavingsGoal[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.goals);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return createDefaultGoals();
  });

  const [currency, setCurrency] = useState<CurrencyCode>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.currency) as CurrencyCode | null;
    return saved && saved in CURRENCIES ? saved : 'INR';
  });

  const [windowMode, setWindowMode] = useState<AnalysisWindow>('2m');
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');

  // Quick-add form state
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<CategoryId>('dining');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<Transaction['method']>('UPI');
  const [dateStr, setDateStr] = useState(() => nowLocalInputValue());

  // Ledger filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCat, setFilterCat] = useState<string>('all');
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.tx, JSON.stringify(transactions));
  }, [transactions]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.goals, JSON.stringify(goals));
  }, [goals]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.currency, currency);
  }, [currency]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const analytics = useMemo(
    () => computeAnalytics(transactions, windowMode),
    [transactions, windowMode]
  );

  const handleTypeChange = (nextType: TransactionType) => {
    setTxType(nextType);
    setCategory(nextType === 'expense' ? 'dining' : 'salary');
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) return;

    const newTx: Transaction = {
      id: `tx-${Date.now()}`,
      type: txType,
      amount: num,
      category,
      note: note.trim() || CATEGORIES[category].label,
      date: dateStr || nowLocalInputValue(),
      method,
    };

    setTransactions((prev) => [newTx, ...prev]);
    setAmount('');
    setNote('');
    setDateStr(nowLocalInputValue());
    setToast(`Logged ${txType === 'income' ? '+' : '-'}${formatMoney(num, currency)} (${CATEGORIES[category].shortLabel})`);
  };

  const handleDeleteTx = (id: string) => {
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    setToast('Transaction removed');
  };

  const handleAddGoal = (goal: Omit<SavingsGoal, 'id' | 'createdAt'>) => {
    const created: SavingsGoal = {
      ...goal,
      id: `goal-${Date.now()}`,
      createdAt: nowLocalInputValue(),
    };
    setGoals((prev) => [created, ...prev]);
    setToast(`Created goal "${created.name}"`);
  };

  const handleAllocateToGoal = (goalId: string, addAmt: number) => {
    setGoals((prev) =>
      prev.map((g) => (g.id === goalId ? { ...g, savedAmount: g.savedAmount + addAmt } : g))
    );
    setToast(`Added ${formatMoney(addAmt, currency)} to goal`);
  };

  const handleDeleteGoal = (goalId: string) => {
    setGoals((prev) => prev.filter((g) => g.id !== goalId));
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsCsv(transactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerflow-expenses-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToast('Exported transactions CSV');
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const imported = parseTransactionsCsv(text);
      if (imported.length > 0) {
        setTransactions((prev) => [...imported, ...prev]);
        setToast(`Imported ${imported.length} transactions`);
      } else {
        setToast('No valid rows found in CSV');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetDemo = () => {
    setTransactions(createSampleTransactions());
    setGoals(createDefaultGoals());
    setToast('Loaded 2-month sample dataset');
  };

  const handleClearAll = () => {
    setTransactions([]);
    setToast('Cleared all transactions');
  };

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .filter((t) => {
        if (filterCat !== 'all' && t.category !== filterCat) return false;
        if (!q) return true;
        const catLabel = CATEGORIES[t.category]?.label.toLowerCase() ?? '';
        return (
          t.note.toLowerCase().includes(q) ||
          catLabel.includes(q) ||
          t.method.toLowerCase().includes(q)
        );
      });
  }, [transactions, searchQuery, filterCat]);

  const categoryOptions = txType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                <path d="M3 17l6-6 4 4 8-8" />
                <path d="M17 7h4v4" />
              </svg>
            </div>
            <div>
              <h1 className="brand-title">LedgerFlow</h1>
              <p className="brand-sub">Live Expense Tracker &amp; Savings Planner</p>
            </div>
          </div>

          <div className="topbar-controls">
            <div className="segmented" role="group" aria-label="Analysis window">
              <button
                type="button"
                className={`seg-btn ${windowMode === '1m' ? 'seg-btn--active' : ''}`}
                onClick={() => setWindowMode('1m')}
              >
                1 Month (30d)
              </button>
              <button
                type="button"
                className={`seg-btn ${windowMode === '2m' ? 'seg-btn--active' : ''}`}
                onClick={() => setWindowMode('2m')}
              >
                2 Months (60d)
              </button>
            </div>

            <select
              className="currency-select"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              aria-label="Select currency"
            >
              {Object.entries(CURRENCIES).map(([code, meta]) => (
                <option key={code} value={code}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </header>

      <main className="main-content">
        {/* Live Quick-Add Entry Bar */}
        <section className="card quick-add-card" aria-label="Quick add transaction">
          <form onSubmit={handleQuickAdd} className="quick-add-form">
            <div className="type-toggle">
              <button
                type="button"
                className={`type-btn ${txType === 'expense' ? 'type-btn--expense' : ''}`}
                onClick={() => handleTypeChange('expense')}
              >
                Expense
              </button>
              <button
                type="button"
                className={`type-btn ${txType === 'income' ? 'type-btn--income' : ''}`}
                onClick={() => handleTypeChange('income')}
              >
                Income
              </button>
            </div>

            <input
              type="number"
              min="1"
              step="any"
              placeholder={`Amount (${CURRENCIES[currency].symbol})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="input-amount mono"
              required
              aria-label="Transaction amount"
            />

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as CategoryId)}
              aria-label="Transaction category"
            >
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              placeholder="Note (e.g., Groceries, Coffee)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="input-note"
              aria-label="Transaction note"
            />

            <select
              value={method}
              onChange={(e) => setMethod(e.target.value as Transaction['method'])}
              aria-label="Payment method"
            >
              <option value="UPI">UPI</option>
              <option value="Card">Card</option>
              <option value="Bank">Bank</option>
              <option value="Cash">Cash</option>
            </select>

            <input
              type="datetime-local"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="input-date"
              aria-label="Transaction date and time"
            />

            <button type="submit" className="btn btn-primary btn-add">
              + Log Live
            </button>
          </form>
        </section>

        {/* Navigation Tabs */}
        <nav className="tabs-bar" aria-label="Primary sections">
          <div className="tabs-list">
            <button
              type="button"
              className={`tab-btn ${activeTab === 'overview' ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab('overview')}
            >
              1m / 2m Analysis
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'planner' ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab('planner')}
            >
              Savings Plan Creator
            </button>
            <button
              type="button"
              className={`tab-btn ${activeTab === 'ledger' ? 'tab-btn--active' : ''}`}
              onClick={() => setActiveTab('ledger')}
            >
              Live Ledger ({transactions.length})
            </button>
          </div>

          <div className="data-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              onChange={handleImportCsv}
              hidden
            />
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => fileInputRef.current?.click()}
            >
              Import CSV
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleExportCsv}>
              Export CSV
            </button>
            <button type="button" className="btn btn-ghost" onClick={handleResetDemo}>
              Reset 2m Demo
            </button>
          </div>
        </nav>

        {activeTab === 'overview' && (
          <div className="overview-stack">
            {/* KPI Row */}
            <section className="kpi-grid" aria-label="Key metrics">
              <div className="card kpi-card">
                <div className="kpi-label">
                  Net Savings ({windowMode === '1m' ? '30d' : '60d'})
                </div>
                <div
                  className={`kpi-value mono ${
                    analytics.netSavings >= 0 ? 'text-emerald' : 'text-coral'
                  }`}
                >
                  {formatMoney(analytics.netSavings, currency)}
                </div>
                <div className="kpi-sub">
                  Savings rate:{' '}
                  <strong className="mono">{analytics.savingsRate.toFixed(1)}%</strong> (target 20%+)
                </div>
              </div>

              <div className="card kpi-card">
                <div className="kpi-label">
                  Total Spend ({windowMode === '1m' ? '30d' : '60d'})
                </div>
                <div className="kpi-value mono">
                  {formatMoney(analytics.totalExpense, currency)}
                </div>
                <div className="kpi-sub">
                  {analytics.momExpenseDeltaPercent !== null ? (
                    <span
                      className={
                        analytics.momExpenseDeltaPercent > 0 ? 'text-coral' : 'text-emerald'
                      }
                    >
                      {analytics.momExpenseDeltaPercent > 0 ? '+' : ''}
                      {analytics.momExpenseDeltaPercent.toFixed(1)}% vs prior 30d
                    </span>
                  ) : (
                    'Add prior month data for MoM'
                  )}
                </div>
              </div>

              <div className="card kpi-card">
                <div className="kpi-label">Monthly Avg Income</div>
                <div className="kpi-value mono">
                  {formatMoney(analytics.monthlyAvgIncome, currency)}
                </div>
                <div className="kpi-sub">
                  Avg surplus:{' '}
                  <strong className="mono">
                    {formatMoney(analytics.monthlyAvgSavings, currency)}/mo
                  </strong>
                </div>
              </div>

              <div className="card kpi-card">
                <div className="kpi-label">Daily Burn Rate</div>
                <div className="kpi-value mono">
                  {formatMoney(analytics.dailyBurnRate, currency)}/day
                </div>
                <div className="kpi-sub">
                  30d pace:{' '}
                  <strong className="mono">
                    {formatMoney(analytics.projectedMonthEndExpense, currency)}
                  </strong>
                </div>
              </div>
            </section>

            {/* Insights Banner */}
            <section className="insights-grid" aria-label="Automated insights">
              {analytics.insights.map((ins) => (
                <div key={ins.id} className={`insight-pill insight-pill--${ins.kind}`}>
                  <div className="insight-title">{ins.title}</div>
                  <div className="insight-detail">{ins.detail}</div>
                </div>
              ))}
            </section>

            {/* Charts & Breakdown */}
            <section className="charts-grid">
              <div className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">30-Day Spending Pace Comparison</h2>
                    <p className="card-subtitle">
                      Cumulative daily spend: Current 30 days vs Prior 30 days
                    </p>
                  </div>
                </div>
                <CumulativeSpendChart data={analytics.cumulativeSeries} currency={currency} />
              </div>

              <div className="card">
                <div className="card-header">
                  <div>
                    <h2 className="card-title">Needs vs Wants Split</h2>
                    <p className="card-subtitle">50/30/20 benchmark across your expenses</p>
                  </div>
                </div>
                <div className="split-card-body">
                  <CategoryDonut
                    items={analytics.categoryBreakdown}
                    totalExpense={analytics.totalExpense}
                    currency={currency}
                  />
                  <div className="bucket-bars">
                    <div className="bucket-row">
                      <div className="bucket-row-top">
                        <span>Needs (Housing, Groceries, Bills)</span>
                        <span className="mono">{analytics.needsPercent.toFixed(0)}%</span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill progress-fill--needs"
                          style={{ width: `${Math.min(100, analytics.needsPercent)}%` }}
                        />
                      </div>
                    </div>
                    <div className="bucket-row">
                      <div className="bucket-row-top">
                        <span>Wants (Dining, Shopping, Leisure)</span>
                        <span className="mono">{analytics.wantsPercent.toFixed(0)}%</span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill progress-fill--wants"
                          style={{ width: `${Math.min(100, analytics.wantsPercent)}%` }}
                        />
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-full"
                      onClick={() => setActiveTab('planner')}
                    >
                      Open Savings Plan Creator →
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* Category Breakdown Table */}
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">Category Breakdown &amp; Month-over-Month Shift</h2>
                  <p className="card-subtitle">
                    Ranked by total spend in your {windowMode === '1m' ? '1-month' : '2-month'} window
                  </p>
                </div>
              </div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Bucket</th>
                      <th className="num">Current 30d</th>
                      <th className="num">Prior 30d</th>
                      <th className="num">MoM Change</th>
                      <th className="num">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.categoryBreakdown.map((item) => (
                      <tr key={item.category.id}>
                        <td>
                          <div className="cat-cell">
                            <span
                              className="cat-dot"
                              style={{ backgroundColor: item.category.color }}
                            />
                            <span>{item.category.label}</span>
                          </div>
                        </td>
                        <td>
                          <span className="bucket-tag">{item.category.bucket}</span>
                        </td>
                        <td className="num mono">
                          {formatMoney(item.currentMonthSpend, currency)}
                        </td>
                        <td className="num mono muted">
                          {formatMoney(item.previousMonthSpend, currency)}
                        </td>
                        <td className="num mono">
                          {item.momDeltaPercent === null ? (
                            <span className="muted">—</span>
                          ) : (
                            <span
                              className={
                                item.momDeltaPercent > 5
                                  ? 'text-coral'
                                  : item.momDeltaPercent < -5
                                  ? 'text-emerald'
                                  : 'muted'
                              }
                            >
                              {item.momDeltaPercent > 0 ? '+' : ''}
                              {item.momDeltaPercent.toFixed(0)}%
                            </span>
                          )}
                        </td>
                        <td className="num mono">{item.sharePercent.toFixed(1)}%</td>
                      </tr>
                    ))}
                    {analytics.categoryBreakdown.length === 0 && (
                      <tr>
                        <td colSpan={6} className="empty-cell">
                          No expenses recorded in this window yet. Log an expense above!
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {activeTab === 'planner' && (
          <SavingsPlanner
            analytics={analytics}
            currency={currency}
            goals={goals}
            onAddGoal={handleAddGoal}
            onAllocateToGoal={handleAllocateToGoal}
            onDeleteGoal={handleDeleteGoal}
          />
        )}

        {activeTab === 'ledger' && (
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Live Transaction Ledger</h2>
                <p className="card-subtitle">
                  All entries persist locally in your browser. Export or import CSV anytime.
                </p>
              </div>
              <button type="button" className="btn-link-danger" onClick={handleClearAll}>
                Clear All Data
              </button>
            </div>

            <div className="ledger-filters">
              <input
                type="search"
                placeholder="Search notes, categories, methods..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="search-input"
                aria-label="Search transactions"
              />
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                aria-label="Filter by category"
              >
                <option value="all">All Categories</option>
                {Object.values(CATEGORIES).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date &amp; Time</th>
                    <th>Category</th>
                    <th>Note</th>
                    <th>Method</th>
                    <th className="num">Amount</th>
                    <th className="num">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((t) => {
                    const cat = CATEGORIES[t.category] ?? CATEGORIES.other;
                    return (
                      <tr key={t.id}>
                        <td className="mono">
                          {formatDateShort(t.date)}{' '}
                          <span className="muted">{formatTimeShort(t.date)}</span>
                        </td>
                        <td>
                          <div className="cat-cell">
                            <span
                              className="cat-dot"
                              style={{ backgroundColor: cat.color }}
                            />
                            <span>{cat.shortLabel}</span>
                          </div>
                        </td>
                        <td>{t.note}</td>
                        <td>
                          <span className="bucket-tag">{t.method}</span>
                        </td>
                        <td
                          className={`num mono ${
                            t.type === 'income' ? 'text-emerald' : ''
                          }`}
                        >
                          {t.type === 'income' ? '+' : '-'}
                          {formatMoney(t.amount, currency)}
                        </td>
                        <td className="num">
                          <button
                            type="button"
                            className="btn-link-danger"
                            onClick={() => handleDeleteTx(t.id)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredTransactions.length === 0 && (
                    <tr>
                      <td colSpan={6} className="empty-cell">
                        No matching transactions found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
