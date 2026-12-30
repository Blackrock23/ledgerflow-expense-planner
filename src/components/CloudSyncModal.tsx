import React, { useState } from 'react';
import type { User } from '@supabase/supabase-js';
import type { AccountProfile } from '../types';
import {
  clearLocalSupabaseConfig,
  formatSyncTime,
  isAdminEmail,
  saveLocalSupabaseConfig,
  type SupabaseConfig,
} from '../utils/cloudSync';

export type SyncStatus = 'unconfigured' | 'signed_out' | 'syncing' | 'synced' | 'error';

export interface SyncConflict {
  cloudAccounts: AccountProfile[];
}

interface CloudSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: SupabaseConfig;
  user: User | null;
  status: SyncStatus;
  lastSyncedAt: string | null;
  errorMessage: string | null;
  localAccountCount: number;
  cloudConflict: SyncConflict | null;
  onConfigChanged: () => void;
  onSignIn: (email: string, password: string) => Promise<string | null>;
  onSignUp: (email: string, password: string) => Promise<{ error: string | null; needsConfirm: boolean }>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onPushLocalToCloud: () => Promise<void>;
  onResolveConflict: (choice: 'merge' | 'cloud' | 'local') => Promise<void>;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  isOpen,
  onClose,
  config,
  user,
  status,
  lastSyncedAt,
  errorMessage,
  localAccountCount,
  cloudConflict,
  onConfigChanged,
  onSignIn,
  onSignUp,
  onSignOut,
  onSyncNow,
  onPushLocalToCloud,
  onResolveConflict,
}) => {
  const [urlInput, setUrlInput] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [editingConfig, setEditingConfig] = useState(false);

  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  if (!isOpen) return null;

  const isConfigured = config.source !== 'none';
  const isEnvManaged = config.source === 'env';
  const userIsAdmin = isAdminEmail(user?.email);
  // Connection form is locked completely when configured via admin Vercel env vars.
  const showConfigForm = !isEnvManaged && (!isConfigured || editingConfig);

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlInput.trim() || !keyInput.trim()) return;
    const err = saveLocalSupabaseConfig(urlInput.trim(), keyInput.trim());
    if (err) {
      setAuthMsg({ kind: 'error', text: err });
      return;
    }
    setUrlInput('');
    setKeyInput('');
    setEditingConfig(false);
    setAuthMsg({ kind: 'info', text: 'Supabase project connected safely. Sign in or create an account below.' });
    onConfigChanged();
  };

  const handleResetLocalConfig = () => {
    clearLocalSupabaseConfig();
    setUrlInput('');
    setKeyInput('');
    setEditingConfig(false);
    setAuthMsg(null);
    onConfigChanged();
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) return;
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      if (authMode === 'signin') {
        const err = await onSignIn(email.trim(), password);
        if (err) {
          setAuthMsg({ kind: 'error', text: err });
        } else {
          setPassword('');
        }
      } else {
        const res = await onSignUp(email.trim(), password);
        if (res.error) {
          setAuthMsg({ kind: 'error', text: res.error });
        } else if (res.needsConfirm) {
          setAuthMsg({
            kind: 'info',
            text: 'Account created! Check your email to confirm, then sign in here.',
          });
          setAuthMode('signin');
        } else {
          setPassword('');
        }
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const statusLabel: Record<SyncStatus, string> = {
    unconfigured: 'Not Connected',
    signed_out: 'Ready to Sign In',
    syncing: 'Syncing…',
    synced: 'Cloud Synced',
    error: 'Sync Error',
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Supabase Cloud Sync"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Cloud Sync (Supabase)</h2>
            <p className="card-subtitle">
              Save all your accounts &amp; history online so your data appears on any device.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className={`sync-status-banner sync-status-banner--${status}`}>
          <span className={`sync-dot sync-dot--${status}`} />
          <div className="sync-status-text">
            <strong>{statusLabel[status]}</strong>
            {userIsAdmin && <span className="account-active-badge" style={{ marginLeft: 6 }}>Admin</span>}
            <span className="muted">
              {user
                ? ` · ${user.email} · Last sync: ${formatSyncTime(lastSyncedAt)}`
                : isConfigured
                ? ' · Sign in to sync across devices'
                : ' · Connect your Supabase project to enable'}
            </span>
          </div>
        </div>

        {errorMessage && <div className="pin-error sync-error-box">{errorMessage}</div>}
        {authMsg && (
          <div className={authMsg.kind === 'error' ? 'pin-error sync-error-box' : 'sync-info-box'}>
            {authMsg.text}
          </div>
        )}

        {showConfigForm ? (
          <form onSubmit={handleSaveConfig} className="account-form">
            <div className="sync-steps-box">
              <div className="sync-steps-title">Admin setup (recommended via Vercel env vars)</div>
              <ol className="sync-steps-list">
                <li>Create a free project at supabase.com and run <code>supabase/schema.sql</code> in SQL Editor</li>
                <li>For production, set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in Vercel so settings stay locked for all users</li>
                <li>Never paste a <code>service_role</code> or <code>sb_secret_</code> key — those are blocked automatically</li>
              </ol>
            </div>

            <label className="field">
              <span>Supabase Project URL (HTTPS)</span>
              <input
                type="url"
                placeholder="https://xxxxx.supabase.co"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                autoComplete="off"
                required
              />
            </label>

            <label className="field">
              <span>Public Anon / Publishable Key (masked)</span>
              <input
                type="password"
                placeholder="Paste public anon or sb_publishable_ key"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                required
              />
            </label>

            <div className="form-actions modal-form-actions">
              {isConfigured && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setUrlInput('');
                    setKeyInput('');
                    setEditingConfig(false);
                  }}
                >
                  Cancel
                </button>
              )}
              <button type="submit" className="btn btn-primary">
                Save Connection
              </button>
            </div>
          </form>
        ) : !user ? (
          <div className="account-form">
            <div className="segmented sync-auth-tabs" role="tablist">
              <button
                type="button"
                className={`seg-btn ${authMode === 'signin' ? 'seg-btn--active' : ''}`}
                onClick={() => {
                  setAuthMode('signin');
                  setAuthMsg(null);
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`seg-btn ${authMode === 'signup' ? 'seg-btn--active' : ''}`}
                onClick={() => {
                  setAuthMode('signup');
                  setAuthMsg(null);
                }}
              >
                Create Cloud Login
              </button>
            </div>

            <form onSubmit={handleAuthSubmit} className="account-form">
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </label>

              <label className="field">
                <span>Password</span>
                <input
                  type="password"
                  placeholder="Min 6 characters"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                />
              </label>

              <button type="submit" className="btn btn-primary btn-full" disabled={authBusy}>
                {authBusy
                  ? 'Please wait…'
                  : authMode === 'signin'
                  ? 'Sign In & Sync Data'
                  : 'Create Account & Upload Local Data'}
              </button>
            </form>

            {config.source === 'local' && (
              <div className="modal-footer-bar">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setEditingConfig(true)}
                >
                  Change Supabase Project
                </button>
                <button
                  type="button"
                  className="btn-link-danger"
                  onClick={handleResetLocalConfig}
                >
                  Disconnect
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="account-form">
            {cloudConflict && (
              <div className="sync-conflict-box">
                <div className="sync-conflict-title">
                  Existing data found both on this device &amp; in the cloud
                </div>
                <p className="sync-conflict-desc">
                  Local has <strong>{localAccountCount}</strong> account(s); cloud has{' '}
                  <strong>{cloudConflict.cloudAccounts.length}</strong> account(s). Choose how to combine them:
                </p>
                <div className="sync-conflict-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => onResolveConflict('merge')}
                    disabled={status === 'syncing'}
                  >
                    Merge Both (Recommended)
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => onResolveConflict('cloud')}
                    disabled={status === 'syncing'}
                  >
                    Use Cloud Only
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => onResolveConflict('local')}
                    disabled={status === 'syncing'}
                  >
                    Overwrite Cloud with Local
                  </button>
                </div>
              </div>
            )}

            <div className="sync-stats-row">
              <div className="sync-stat">
                <span className="plan-stat-label">Synced Accounts</span>
                <span className="plan-stat-val mono">{localAccountCount}</span>
              </div>
              <div className="sync-stat">
                <span className="plan-stat-label">Auto-Save</span>
                <span className="plan-stat-val text-emerald">Enabled</span>
              </div>
              <div className="sync-stat">
                <span className="plan-stat-label">Last Synced</span>
                <span className="plan-stat-val mono">{formatSyncTime(lastSyncedAt)}</span>
              </div>
            </div>

            <div className="modal-actions-grid">
              <button
                type="button"
                className="btn btn-primary"
                onClick={onSyncNow}
                disabled={status === 'syncing'}
              >
                {status === 'syncing' ? 'Syncing…' : 'Sync & Merge Now'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onPushLocalToCloud}
                disabled={status === 'syncing'}
              >
                Upload Local Backup
              </button>
            </div>

            <div className="modal-footer-bar">
              {config.source === 'local' ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setEditingConfig(true)}
                >
                  Supabase Settings
                </button>
              ) : (
                <span className="muted" style={{ fontSize: '0.78rem' }}>
                  Connected via environment config
                </span>
              )}
              <button type="button" className="btn-link-danger" onClick={onSignOut}>
                Sign Out
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
