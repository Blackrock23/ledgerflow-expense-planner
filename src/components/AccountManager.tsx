import React, { useRef, useState } from 'react';
import { ACCOUNT_COLORS, CURRENCIES } from '../data/categories';
import type { AccountProfile, CurrencyCode } from '../types';
import { formatMoney } from '../utils/analytics';

interface AccountManagerProps {
  accounts: AccountProfile[];
  activeAccount: AccountProfile;
  isOpen: boolean;
  onClose: () => void;
  onSwitchAccount: (id: string) => void;
  onCreateAccount: (params: {
    name: string;
    color: string;
    currency: CurrencyCode;
    pin?: string;
    withSampleData: boolean;
  }) => void;
  onUpdateAccount: (
    id: string,
    patch: Partial<Pick<AccountProfile, 'name' | 'color' | 'currency' | 'pin'>>
  ) => void;
  onDeleteAccount: (id: string) => void;
  onExportBackup: (account: AccountProfile) => void;
  onImportBackup: (jsonText: string) => void;
}

type ModalView = 'list' | 'create' | 'edit';

export const AccountManager: React.FC<AccountManagerProps> = ({
  accounts,
  activeAccount,
  isOpen,
  onClose,
  onSwitchAccount,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  onExportBackup,
  onImportBackup,
}) => {
  const [view, setView] = useState<ModalView>('list');

  // Create form state
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(
    ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length]
  );
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>(activeAccount.currency);
  const [newPin, setNewPin] = useState('');
  const [withSampleData, setWithSampleData] = useState(false);

  // Edit form state
  const [editName, setEditName] = useState(activeAccount.name);
  const [editColor, setEditColor] = useState(activeAccount.color);
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>(activeAccount.currency);
  const [editPin, setEditPin] = useState(activeAccount.pin ?? '');

  // PIN unlock prompt
  const [pendingUnlockId, setPendingUnlockId] = useState<string | null>(null);
  const [pinAttempt, setPinAttempt] = useState('');
  const [pinError, setPinError] = useState('');

  const backupInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const openEditView = () => {
    setEditName(activeAccount.name);
    setEditColor(activeAccount.color);
    setEditCurrency(activeAccount.currency);
    setEditPin(activeAccount.pin ?? '');
    setView('edit');
  };

  const openCreateView = () => {
    setNewName('');
    setNewColor(ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length]);
    setNewCurrency(activeAccount.currency);
    setNewPin('');
    setWithSampleData(false);
    setView('create');
  };

  const handleClose = () => {
    setView('list');
    setPendingUnlockId(null);
    setPinAttempt('');
    setPinError('');
    onClose();
  };

  const handleSelectAccount = (acct: AccountProfile) => {
    if (acct.id === activeAccount.id) {
      handleClose();
      return;
    }
    if (acct.pin) {
      setPendingUnlockId(acct.id);
      setPinAttempt('');
      setPinError('');
      return;
    }
    onSwitchAccount(acct.id);
    handleClose();
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = accounts.find((a) => a.id === pendingUnlockId);
    if (!target) return;
    if (pinAttempt.trim() === target.pin) {
      onSwitchAccount(target.id);
      handleClose();
    } else {
      setPinError('Incorrect PIN. Please try again.');
    }
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onCreateAccount({
      name: newName.trim(),
      color: newColor,
      currency: newCurrency,
      pin: newPin.trim() || undefined,
      withSampleData,
    });
    handleClose();
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    onUpdateAccount(activeAccount.id, {
      name: editName.trim(),
      color: editColor,
      currency: editCurrency,
      pin: editPin.trim() || undefined,
    });
    setView('list');
  };

  const handleBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      onImportBackup(String(reader.result || ''));
      handleClose();
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const getNetBalance = (acct: AccountProfile) => {
    const income = acct.transactions
      .filter((t) => t.type === 'income')
      .reduce((s, t) => s + t.amount, 0);
    const expense = acct.transactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    return income - expense;
  };

  const pendingAccount = accounts.find((a) => a.id === pendingUnlockId) ?? null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Manage expense accounts"
      onClick={handleClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              {view === 'list' && 'Accounts & Expense Flows'}
              {view === 'create' && 'Create New Account'}
              {view === 'edit' && `Edit "${activeAccount.name}"`}
            </h2>
            <p className="card-subtitle">
              {view === 'list' && 'Each person gets a separate ledger, goals, and currency.'}
              {view === 'create' && 'Set up a separate profile for a family member, roommate, or business.'}
              {view === 'edit' && 'Update profile details or add a 4-digit privacy PIN.'}
            </p>
          </div>
          <button type="button" className="btn btn-ghost modal-close" onClick={handleClose} aria-label="Close">
            ✕
          </button>
        </div>

        {view === 'list' && !pendingAccount && (
          <>
            <div className="account-list">
              {accounts.map((acct) => {
                const isActive = acct.id === activeAccount.id;
                const net = getNetBalance(acct);
                return (
                  <button
                    key={acct.id}
                    type="button"
                    className={`account-row ${isActive ? 'account-row--active' : ''}`}
                    onClick={() => handleSelectAccount(acct)}
                  >
                    <div className="account-avatar" style={{ backgroundColor: acct.color }}>
                      {acct.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="account-info">
                      <div className="account-name-line">
                        <span className="account-name">{acct.name}</span>
                        {acct.pin && <span className="account-pin-badge">PIN</span>}
                        {isActive && <span className="account-active-badge">Active</span>}
                      </div>
                      <div className="account-meta">
                        {acct.transactions.length} entries · {acct.goals.length} goals · {acct.currency}
                      </div>
                    </div>
                    <div className="account-balance mono">
                      {acct.pin && !isActive ? (
                        <span className="muted">Locked</span>
                      ) : (
                        <span className={net >= 0 ? 'text-emerald' : 'text-coral'}>
                          {formatMoney(net, acct.currency, true)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="modal-actions-grid">
              <button type="button" className="btn btn-primary" onClick={openCreateView}>
                + Add New Account
              </button>
              <button type="button" className="btn btn-secondary" onClick={openEditView}>
                Edit Active Account
              </button>
            </div>

            <div className="modal-footer-bar">
              <input
                ref={backupInputRef}
                type="file"
                accept=".json"
                onChange={handleBackupFile}
                hidden
              />
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => onExportBackup(activeAccount)}
              >
                Export Backup (.json)
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => backupInputRef.current?.click()}
              >
                Import Account (.json)
              </button>
            </div>
            <p className="modal-privacy-note">
              Saved locally and auto-synced across devices when signed into <strong>Cloud Sync</strong>. You can also export a JSON backup anytime.
            </p>
          </>
        )}

        {view === 'list' && pendingAccount && (
          <form onSubmit={handleUnlockSubmit} className="pin-unlock-form">
            <div className="account-row account-row--active">
              <div className="account-avatar" style={{ backgroundColor: pendingAccount.color }}>
                {pendingAccount.name.charAt(0).toUpperCase()}
              </div>
              <div className="account-info">
                <div className="account-name">{pendingAccount.name}</div>
                <div className="account-meta">Enter 4-digit PIN to switch into this expense flow</div>
              </div>
            </div>
            <label className="field">
              <span>Account PIN</span>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="Enter PIN"
                value={pinAttempt}
                onChange={(e) => {
                  setPinAttempt(e.target.value);
                  setPinError('');
                }}
                autoFocus
                required
              />
            </label>
            {pinError && <div className="pin-error">{pinError}</div>}
            <div className="form-actions modal-form-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setPendingUnlockId(null);
                  setPinAttempt('');
                  setPinError('');
                }}
              >
                Back
              </button>
              <button type="submit" className="btn btn-primary">
                Unlock &amp; Switch
              </button>
            </div>
          </form>
        )}

        {view === 'create' && (
          <form onSubmit={handleCreateSubmit} className="account-form">
            <div className="form-row">
              <label className="field">
                <span>Person / Account Name</span>
                <input
                  type="text"
                  placeholder="e.g., Rahul, Mom, Side Business"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  autoFocus
                  required
                />
              </label>
              <label className="field">
                <span>Default Currency</span>
                <select
                  value={newCurrency}
                  onChange={(e) => setNewCurrency(e.target.value as CurrencyCode)}
                >
                  {Object.entries(CURRENCIES).map(([code, meta]) => (
                    <option key={code} value={code}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="field">
              <span>Profile Color</span>
              <div className="color-swatches">
                {ACCOUNT_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`color-swatch ${newColor === color ? 'color-swatch--active' : ''}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setNewColor(color)}
                    aria-label={`Select color ${color}`}
                  />
                ))}
              </div>
            </div>

            <label className="field">
              <span>Optional Privacy PIN (local lock)</span>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="Leave blank for instant switching"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
              />
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={withSampleData}
                onChange={(e) => setWithSampleData(e.target.checked)}
              />
              <span>Pre-load 2-month sample transactions &amp; goals</span>
            </label>

            <div className="form-actions modal-form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setView('list')}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Create &amp; Switch
              </button>
            </div>
          </form>
        )}

        {view === 'edit' && (
          <form onSubmit={handleEditSubmit} className="account-form">
            <div className="form-row">
              <label className="field">
                <span>Account Name</span>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Currency</span>
                <select
                  value={editCurrency}
                  onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                >
                  {Object.entries(CURRENCIES).map(([code, meta]) => (
                    <option key={code} value={code}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="field">
              <span>Profile Color</span>
              <div className="color-swatches">
                {ACCOUNT_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`color-swatch ${editColor === color ? 'color-swatch--active' : ''}`}
                    style={{ backgroundColor: color }}
                    onClick={() => setEditColor(color)}
                    aria-label={`Select color ${color}`}
                  />
                ))}
              </div>
            </div>

            <label className="field">
              <span>Privacy PIN (leave empty to remove lock)</span>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="No PIN set"
                value={editPin}
                onChange={(e) => setEditPin(e.target.value)}
              />
            </label>

            <div className="edit-footer">
              {accounts.length > 1 ? (
                <button
                  type="button"
                  className="btn-link-danger"
                  onClick={() => {
                    onDeleteAccount(activeAccount.id);
                    handleClose();
                  }}
                >
                  Delete Account
                </button>
              ) : (
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  At least 1 account is required
                </span>
              )}
              <div style={{ display: 'flex', gap: '8px' }}>
                <button type="button" className="btn btn-ghost" onClick={() => setView('list')}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Changes
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
