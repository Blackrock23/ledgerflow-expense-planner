import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { AccountManager } from './components/AccountManager';
import { CategoryDonut, CumulativeSpendChart } from './components/Charts';
import { CloudSyncModal, type SyncConflict, type SyncStatus } from './components/CloudSyncModal';
import { SavingsPlanner } from './components/SavingsPlanner';
import {
  ACCOUNT_COLORS,
  CATEGORIES,
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  createAccountProfile,
  createDefaultGoals,
  createSampleTransactions,
} from './data/categories';
import type {
  AccountProfile,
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
import {
  deleteCloudAccount,
  fetchCloudAccounts,
  getSupabaseClient,
  getSupabaseConfig,
  isUsingDefaultSampleOnly,
  mergeAccountLists,
  upsertCloudAccounts,
} from './utils/cloudSync';

const STORAGE_KEYS = {
  accounts: 'ledgerflow_accounts_v2',
  activeAccount: 'ledgerflow_active_account_v2',
  // Legacy v1 keys (migrated automatically on first load)
  legacyTx: 'ledgerflow_transactions_v1',
  legacyGoals: 'ledgerflow_goals_v1',
  legacyCurrency: 'ledgerflow_currency_v1',
};

function loadInitialAccounts(): AccountProfile[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.accounts);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore corrupt storage
  }

  // Migrate legacy single-user v1 data into default "Personal" account
  let legacyTx: Transaction[] | undefined;
  let legacyGoals: SavingsGoal[] | undefined;
  let legacyCurrency: CurrencyCode = 'INR';

  try {
    const rawTx = localStorage.getItem(STORAGE_KEYS.legacyTx);
    if (rawTx) {
      const parsed = JSON.parse(rawTx);
      if (Array.isArray(parsed) && parsed.length > 0) legacyTx = parsed;
    }
    const rawGoals = localStorage.getItem(STORAGE_KEYS.legacyGoals);
    if (rawGoals) {
      const parsed = JSON.parse(rawGoals);
      if (Array.isArray(parsed) && parsed.length > 0) legacyGoals = parsed;
    }
    const rawCur = localStorage.getItem(STORAGE_KEYS.legacyCurrency) as CurrencyCode | null;
    if (rawCur && rawCur in CURRENCIES) legacyCurrency = rawCur;
  } catch {
    // fallback to sample
  }

  return [
    createAccountProfile({
      id: 'acct-personal',
      name: 'Personal',
      color: ACCOUNT_COLORS[0],
      currency: legacyCurrency,
      transactions: legacyTx ?? createSampleTransactions(),
      goals: legacyGoals ?? createDefaultGoals(),
    }),
  ];
}

type ActiveTab = 'overview' | 'planner' | 'ledger';

export function App() {
  const [accounts, setAccounts] = useState<AccountProfile[]>(loadInitialAccounts);
  const [activeAccountId, setActiveAccountId] = useState<string>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.activeAccount);
    return saved || accounts[0]?.id || 'acct-personal';
  });
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [configTick, setConfigTick] = useState(0);

  const supabaseConfig = useMemo(() => {
    void configTick;
    return getSupabaseConfig();
  }, [configTick]);

  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    getSupabaseConfig().source === 'none' ? 'unconfigured' : 'signed_out'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [cloudConflict, setCloudConflict] = useState<SyncConflict | null>(null);

  const accountsRef = useRef<AccountProfile[]>(accounts);
  const suppressAutoPushRef = useRef(false);
  const initialCloudPullDoneRef = useRef(false);

  useEffect(() => {
    accountsRef.current = accounts;
  }, [accounts]);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0],
    [accounts, activeAccountId]
  );

  const transactions = activeAccount.transactions;
  const goals = activeAccount.goals;
  const currency = activeAccount.currency;

  const updateActiveAccount = (updater: (acct: AccountProfile) => AccountProfile) => {
    setAccounts((prev) =>
      prev.map((acct) => (acct.id === activeAccount.id ? updater(acct) : acct))
    );
  };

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
    localStorage.setItem(STORAGE_KEYS.accounts, JSON.stringify(accounts));
  }, [accounts]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.activeAccount, activeAccount.id);
  }, [activeAccount.id]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const hydrateFromCloud = useCallback(async (user: User, isManualSync = false) => {
    const client = getSupabaseClient();
    if (!client) return;
    setSyncStatus('syncing');
    setSyncError(null);

    try {
      const cloudAccounts = await fetchCloudAccounts(client, user.id);
      const localAccounts = accountsRef.current;

      if (cloudAccounts.length === 0) {
        // Brand-new cloud account: upload existing local accounts so prior data is preserved.
        await upsertCloudAccounts(client, user.id, localAccounts);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        initialCloudPullDoneRef.current = true;
        setCloudConflict(null);
        setToast(`Backed up ${localAccounts.length} account(s) to cloud`);
        return;
      }

      if (isUsingDefaultSampleOnly(localAccounts)) {
        // Fresh device with default demo data: pull cloud accounts cleanly.
        suppressAutoPushRef.current = true;
        setAccounts(cloudAccounts);
        setActiveAccountId(cloudAccounts[0].id);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        initialCloudPullDoneRef.current = true;
        setCloudConflict(null);
        setToast(`Loaded ${cloudAccounts.length} account(s) from cloud`);
        return;
      }

      if (isManualSync) {
        const merged = mergeAccountLists(localAccounts, cloudAccounts);
        suppressAutoPushRef.current = true;
        setAccounts(merged);
        if (!merged.some((a) => a.id === activeAccountId)) {
          setActiveAccountId(merged[0].id);
        }
        await upsertCloudAccounts(client, user.id, merged);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        initialCloudPullDoneRef.current = true;
        setCloudConflict(null);
        setToast('Synced & merged with cloud');
        return;
      }

      const localFingerprint = JSON.stringify(
        localAccounts.map((a) => ({ id: a.id, n: a.transactions.length, g: a.goals.length, c: a.currency, name: a.name }))
      );
      const cloudFingerprint = JSON.stringify(
        cloudAccounts.map((a) => ({ id: a.id, n: a.transactions.length, g: a.goals.length, c: a.currency, name: a.name }))
      );

      if (localFingerprint === cloudFingerprint) {
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
        initialCloudPullDoneRef.current = true;
        setCloudConflict(null);
      } else {
        // Pause auto-push until user chooses merge / cloud / local
        setCloudConflict({ cloudAccounts });
        setSyncStatus('signed_out');
        initialCloudPullDoneRef.current = false;
        setIsSyncModalOpen(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync with Supabase';
      setSyncError(msg);
      setSyncStatus('error');
    }
  }, [activeAccountId]);

  // Listen to Supabase Auth session changes
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      initialCloudPullDoneRef.current = false;
      return;
    }

    let mounted = true;
    client.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const user = data.session?.user ?? null;
      setCloudUser(user);
      if (user) {
        void hydrateFromCloud(user, false);
      } else {
        setSyncStatus('signed_out');
        initialCloudPullDoneRef.current = false;
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      const user = session?.user ?? null;
      setCloudUser(user);
      if (event === 'SIGNED_OUT' || !user) {
        setSyncStatus('signed_out');
        setCloudConflict(null);
        initialCloudPullDoneRef.current = false;
      } else if (event === 'SIGNED_IN') {
        void hydrateFromCloud(user, false);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [configTick, hydrateFromCloud]);

  // Auto-save account edits to Supabase (debounced)
  useEffect(() => {
    if (!cloudUser || !initialCloudPullDoneRef.current || cloudConflict) return;
    if (suppressAutoPushRef.current) {
      suppressAutoPushRef.current = false;
      return;
    }

    const client = getSupabaseClient();
    if (!client) return;

    const timer = setTimeout(async () => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        await upsertCloudAccounts(client, cloudUser.id, accounts);
        setLastSyncedAt(new Date().toISOString());
        setSyncStatus('synced');
      } catch (err) {
        setSyncError(err instanceof Error ? err.message : 'Auto-sync failed');
        setSyncStatus('error');
      }
    }, 800);

    return () => clearTimeout(timer);
  }, [accounts, cloudUser, cloudConflict]);

  const handleSignIn = async (email: string, password: string): Promise<string | null> => {
    const client = getSupabaseClient();
    if (!client) return 'Supabase is not configured yet.';
    setSyncError(null);
    const { error } = await client.auth.signInWithPassword({ email, password });
    return error ? error.message : null;
  };

  const handleSignUp = async (
    email: string,
    password: string
  ): Promise<{ error: string | null; needsConfirm: boolean }> => {
    const client = getSupabaseClient();
    if (!client) return { error: 'Supabase is not configured yet.', needsConfirm: false };
    setSyncError(null);
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) return { error: error.message, needsConfirm: false };
    return { error: null, needsConfirm: !data.session };
  };

  const handleSignOut = async () => {
    const client = getSupabaseClient();
    if (client) await client.auth.signOut();
    setCloudUser(null);
    setCloudConflict(null);
    initialCloudPullDoneRef.current = false;
    setSyncStatus(supabaseConfig.source === 'none' ? 'unconfigured' : 'signed_out');
    setToast('Signed out of cloud sync');
  };

  const handleSyncNow = async () => {
    if (!cloudUser) return;
    await hydrateFromCloud(cloudUser, true);
  };

  const handlePushLocalToCloud = async () => {
    const client = getSupabaseClient();
    if (!client || !cloudUser) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      await upsertCloudAccounts(client, cloudUser.id, accountsRef.current);
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus('synced');
      setCloudConflict(null);
      initialCloudPullDoneRef.current = true;
      setToast('Uploaded all local accounts to cloud');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Upload failed');
      setSyncStatus('error');
    }
  };

  const handleResolveConflict = async (choice: 'merge' | 'cloud' | 'local') => {
    const client = getSupabaseClient();
    if (!client || !cloudUser || !cloudConflict) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      if (choice === 'merge') {
        const merged = mergeAccountLists(accountsRef.current, cloudConflict.cloudAccounts);
        suppressAutoPushRef.current = true;
        setAccounts(merged);
        if (!merged.some((a) => a.id === activeAccountId)) setActiveAccountId(merged[0].id);
        await upsertCloudAccounts(client, cloudUser.id, merged);
        setToast('Merged local & cloud data');
      } else if (choice === 'cloud') {
        suppressAutoPushRef.current = true;
        setAccounts(cloudConflict.cloudAccounts);
        setActiveAccountId(cloudConflict.cloudAccounts[0].id);
        setToast('Loaded cloud data');
      } else {
        await upsertCloudAccounts(client, cloudUser.id, accountsRef.current);
        setToast('Uploaded local data to cloud');
      }
      setCloudConflict(null);
      initialCloudPullDoneRef.current = true;
      setLastSyncedAt(new Date().toISOString());
      setSyncStatus('synced');
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Could not resolve sync conflict');
      setSyncStatus('error');
    }
  };

  const analytics = useMemo(
    () => computeAnalytics(transactions, windowMode),
    [transactions, windowMode]
  );

  const handleSwitchAccount = (id: string) => {
    const target = accounts.find((a) => a.id === id);
    if (!target) return;
    setActiveAccountId(id);
    setSearchQuery('');
    setFilterCat('all');
    setToast(`Switched to "${target.name}"`);
  };

  const handleCreateAccount = (params: {
    name: string;
    color: string;
    currency: CurrencyCode;
    pin?: string;
    withSampleData: boolean;
  }) => {
    const created = createAccountProfile(params);
    setAccounts((prev) => [...prev, created]);
    setActiveAccountId(created.id);
    setSearchQuery('');
    setFilterCat('all');
    setActiveTab('overview');
    setToast(`Created account "${created.name}"`);
  };

  const handleUpdateAccount = (
    id: string,
    patch: Partial<Pick<AccountProfile, 'name' | 'color' | 'currency' | 'pin'>>
  ) => {
    setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
    setToast('Account updated');
  };

  const handleDeleteAccount = (id: string) => {
    if (accounts.length <= 1) return;
    const target = accounts.find((a) => a.id === id);
    const remaining = accounts.filter((a) => a.id !== id);
    setAccounts(remaining);
    if (activeAccountId === id) {
      setActiveAccountId(remaining[0].id);
    }
    if (cloudUser) {
      const client = getSupabaseClient();
      if (client) {
        void deleteCloudAccount(client, cloudUser.id, id).catch(() => {
          setSyncError('Deleted locally, but cloud delete failed.');
          setSyncStatus('error');
        });
      }
    }
    setToast(`Deleted account "${target?.name ?? ''}"`);
  };

  const handleExportBackup = (account: AccountProfile) => {
    const slug = account.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'account';
    const blob = new Blob([JSON.stringify(account, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerflow-${slug}-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(`Exported backup for "${account.name}"`);
  };

  const handleImportBackup = (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<AccountProfile>;
      if (!parsed || typeof parsed.name !== 'string' || !Array.isArray(parsed.transactions)) {
        setToast('Invalid account backup JSON');
        return;
      }
      const imported = createAccountProfile({
        name: parsed.name,
        color: parsed.color && ACCOUNT_COLORS.includes(parsed.color)
          ? parsed.color
          : ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length],
        currency: parsed.currency && parsed.currency in CURRENCIES ? parsed.currency : 'INR',
        pin: typeof parsed.pin === 'string' ? parsed.pin : undefined,
        transactions: parsed.transactions,
        goals: Array.isArray(parsed.goals) ? parsed.goals : [],
      });
      setAccounts((prev) => [...prev, imported]);
      setActiveAccountId(imported.id);
      setToast(`Imported account "${imported.name}"`);
    } catch {
      setToast('Could not read JSON backup file');
    }
  };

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

    updateActiveAccount((acct) => ({
      ...acct,
      transactions: [newTx, ...acct.transactions],
    }));
    setAmount('');
    setNote('');
    setDateStr(nowLocalInputValue());
    setToast(`Logged ${txType === 'income' ? '+' : '-'}${formatMoney(num, currency)} (${CATEGORIES[category].shortLabel})`);
  };

  const handleDeleteTx = (id: string) => {
    updateActiveAccount((acct) => ({
      ...acct,
      transactions: acct.transactions.filter((t) => t.id !== id),
    }));
    setToast('Transaction removed');
  };

  const handleAddGoal = (goal: Omit<SavingsGoal, 'id' | 'createdAt'>) => {
    const created: SavingsGoal = {
      ...goal,
      id: `goal-${Date.now()}`,
      createdAt: nowLocalInputValue(),
    };
    updateActiveAccount((acct) => ({
      ...acct,
      goals: [created, ...acct.goals],
    }));
    setToast(`Created goal "${created.name}"`);
  };

  const handleAllocateToGoal = (goalId: string, addAmt: number) => {
    updateActiveAccount((acct) => ({
      ...acct,
      goals: acct.goals.map((g) => (g.id === goalId ? { ...g, savedAmount: g.savedAmount + addAmt } : g)),
    }));
    setToast(`Added ${formatMoney(addAmt, currency)} to goal`);
  };

  const handleDeleteGoal = (goalId: string) => {
    updateActiveAccount((acct) => ({
      ...acct,
      goals: acct.goals.filter((g) => g.id !== goalId),
    }));
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsCsv(transactions);
    const slug = activeAccount.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'account';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledgerflow-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(`Exported CSV for "${activeAccount.name}"`);
  };

  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const imported = parseTransactionsCsv(text);
      if (imported.length > 0) {
        updateActiveAccount((acct) => ({
          ...acct,
          transactions: [...imported, ...acct.transactions],
        }));
        setToast(`Imported ${imported.length} transactions into "${activeAccount.name}"`);
      } else {
        setToast('No valid rows found in CSV');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleResetDemo = () => {
    updateActiveAccount((acct) => ({
      ...acct,
      transactions: createSampleTransactions(),
      goals: createDefaultGoals(),
    }));
    setToast(`Loaded 2-month sample dataset for "${activeAccount.name}"`);
  };

  const handleClearAll = () => {
    updateActiveAccount((acct) => ({
      ...acct,
      transactions: [],
    }));
    setToast(`Cleared transactions in "${activeAccount.name}"`);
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
              <p className="brand-sub">Multi-Account Expense Tracker &amp; Savings Planner</p>
            </div>
          </div>

          <div className="topbar-controls">
            <button
              type="button"
              className="account-switcher-btn"
              onClick={() => setIsAccountModalOpen(true)}
              aria-label="Switch or manage accounts"
            >
              <span
                className="account-switcher-avatar"
                style={{ backgroundColor: activeAccount.color }}
              >
                {activeAccount.name.charAt(0).toUpperCase()}
              </span>
              <span className="account-switcher-name">{activeAccount.name}</span>
              <span className="account-switcher-caret" aria-hidden="true">▾</span>
            </button>

            <button
              type="button"
              className="sync-pill-btn"
              onClick={() => setIsSyncModalOpen(true)}
              aria-label="Open Supabase Cloud Sync settings"
            >
              <span className={`sync-dot sync-dot--${syncStatus}`} />
              <span>
                {syncStatus === 'synced'
                  ? 'Synced'
                  : syncStatus === 'syncing'
                  ? 'Syncing…'
                  : syncStatus === 'error'
                  ? 'Sync Error'
                  : 'Cloud Sync'}
              </span>
            </button>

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
              onChange={(e) =>
                updateActiveAccount((acct) => ({
                  ...acct,
                  currency: e.target.value as CurrencyCode,
                }))
              }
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
            key={activeAccount.id}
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
                <h2 className="card-title">Live Transaction Ledger — {activeAccount.name}</h2>
                <p className="card-subtitle">
                  Entries are scoped to "{activeAccount.name}" and stored locally. Export or import CSV anytime.
                </p>
              </div>
              <button type="button" className="btn-link-danger" onClick={handleClearAll}>
                Clear Account Data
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

      <AccountManager
        accounts={accounts}
        activeAccount={activeAccount}
        isOpen={isAccountModalOpen}
        onClose={() => setIsAccountModalOpen(false)}
        onSwitchAccount={handleSwitchAccount}
        onCreateAccount={handleCreateAccount}
        onUpdateAccount={handleUpdateAccount}
        onDeleteAccount={handleDeleteAccount}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
      />

      <CloudSyncModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        config={supabaseConfig}
        user={cloudUser}
        status={syncStatus}
        lastSyncedAt={lastSyncedAt}
        errorMessage={syncError}
        localAccountCount={accounts.length}
        cloudConflict={cloudConflict}
        onConfigChanged={() => {
          const next = getSupabaseConfig();
          setConfigTick((t) => t + 1);
          setSyncError(null);
          setCloudConflict(null);
          if (next.source === 'none') {
            setCloudUser(null);
            setSyncStatus('unconfigured');
          } else {
            setSyncStatus('signed_out');
          }
        }}
        onSignIn={handleSignIn}
        onSignUp={handleSignUp}
        onSignOut={handleSignOut}
        onSyncNow={handleSyncNow}
        onPushLocalToCloud={handlePushLocalToCloud}
        onResolveConflict={handleResolveConflict}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;

