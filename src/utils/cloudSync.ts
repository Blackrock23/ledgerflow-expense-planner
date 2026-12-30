import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { AccountProfile, CurrencyCode, SavingsGoal, Transaction } from '../types';
import { CURRENCIES } from '../data/categories';

const CONFIG_KEYS = {
  url: 'ledgerflow_supabase_url',
  anonKey: 'ledgerflow_supabase_anon_key',
};

const TABLE_NAME = 'ledgerflow_accounts';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
  source: 'env' | 'local' | 'none';
}

function decodeJwtRole(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { role?: unknown };
    return typeof payload.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

/**
 * Rejects private/admin Supabase keys (sb_secret_* or service_role JWTs)
 * and non-HTTPS URLs so privileged credentials are never stored in the browser.
 */
export function validateSupabaseConnection(url: string, key: string): string | null {
  const cleanUrl = url.trim();
  const cleanKey = key.trim();
  if (!cleanUrl || !cleanKey) {
    return 'Both Project URL and public anon/publishable key are required.';
  }

  let parsed: URL;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    return 'Please enter a valid Supabase Project URL (https://...).';
  }

  const isLocalHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
  if (parsed.protocol !== 'https:' && !isLocalHost) {
    return 'Supabase Project URL must use HTTPS.';
  }

  if (cleanKey.startsWith('sb_secret_')) {
    return 'Blocked: sb_secret_ keys are private admin keys and must never be used in the browser. Use your public anon or sb_publishable_ key instead.';
  }

  const role = decodeJwtRole(cleanKey);
  if (role === 'service_role') {
    return 'Blocked: service_role keys grant full admin access and must never be exposed in the browser. Use your public anon key with RLS enabled instead.';
  }

  return null;
}

export function isAdminEmail(email: string | null | undefined): boolean {
  const adminEmail = (import.meta.env.VITE_LEDGERFLOW_ADMIN_EMAIL as string | undefined)?.trim().toLowerCase() ?? '';
  if (!adminEmail) return false;
  return (email ?? '').trim().toLowerCase() === adminEmail;
}

export function getAdminEmailConfigured(): boolean {
  return Boolean((import.meta.env.VITE_LEDGERFLOW_ADMIN_EMAIL as string | undefined)?.trim());
}

interface AccountRow {
  user_id: string;
  id: string;
  name: string;
  color: string;
  currency: string;
  pin: string | null;
  transactions: Transaction[];
  goals: SavingsGoal[];
  created_at: string;
  updated_at: string;
}

let cachedKey = '';
let cachedClient: SupabaseClient | null = null;

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
  if (envUrl && envKey && validateSupabaseConnection(envUrl, envKey) === null) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  try {
    const localUrl = localStorage.getItem(CONFIG_KEYS.url)?.trim() ?? '';
    const localKey = localStorage.getItem(CONFIG_KEYS.anonKey)?.trim() ?? '';
    if (localUrl && localKey && validateSupabaseConnection(localUrl, localKey) === null) {
      return { url: localUrl, anonKey: localKey, source: 'local' };
    }
  } catch {
    // ignore storage access errors
  }

  return { url: '', anonKey: '', source: 'none' };
}

export function saveLocalSupabaseConfig(url: string, anonKey: string): string | null {
  const validationError = validateSupabaseConnection(url, anonKey);
  if (validationError) return validationError;
  localStorage.setItem(CONFIG_KEYS.url, url.trim());
  localStorage.setItem(CONFIG_KEYS.anonKey, anonKey.trim());
  cachedClient = null;
  cachedKey = '';
  return null;
}

export function clearLocalSupabaseConfig(): void {
  localStorage.removeItem(CONFIG_KEYS.url);
  localStorage.removeItem(CONFIG_KEYS.anonKey);
  cachedClient = null;
  cachedKey = '';
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.anonKey) return null;

  const key = `${cfg.url}|${cfg.anonKey}`;
  if (cachedClient && cachedKey === key) {
    return cachedClient;
  }

  try {
    cachedClient = createClient(cfg.url, cfg.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
    cachedKey = key;
    return cachedClient;
  } catch {
    return null;
  }
}

export function isUsingDefaultSampleOnly(accounts: AccountProfile[]): boolean {
  if (accounts.length !== 1) return false;
  const acct = accounts[0];
  if (acct.id !== 'acct-personal') return false;
  if (acct.transactions.length === 0) return true;
  return acct.transactions.every((t) => t.id.startsWith('sample-'));
}

function rowToAccount(row: AccountRow): AccountProfile {
  const safeCurrency: CurrencyCode =
    row.currency && row.currency in CURRENCIES ? (row.currency as CurrencyCode) : 'INR';
  return {
    id: row.id,
    name: row.name,
    color: row.color || '#0E7C5B',
    currency: safeCurrency,
    pin: row.pin ?? undefined,
    createdAt: row.created_at,
    transactions: Array.isArray(row.transactions) ? row.transactions : [],
    goals: Array.isArray(row.goals) ? row.goals : [],
  };
}

function accountToRow(userId: string, acct: AccountProfile): Omit<AccountRow, 'updated_at'> {
  return {
    user_id: userId,
    id: acct.id,
    name: acct.name,
    color: acct.color,
    currency: acct.currency,
    pin: acct.pin ?? null,
    transactions: acct.transactions,
    goals: acct.goals,
    created_at: acct.createdAt || new Date().toISOString(),
  };
}

export async function fetchCloudAccounts(
  client: SupabaseClient,
  userId: string
): Promise<AccountProfile[]> {
  const { data, error } = await client
    .from(TABLE_NAME)
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return ((data as AccountRow[]) ?? []).map(rowToAccount);
}

export async function upsertCloudAccounts(
  client: SupabaseClient,
  userId: string,
  accounts: AccountProfile[]
): Promise<void> {
  if (accounts.length === 0) return;
  const rows = accounts.map((acct) => accountToRow(userId, acct));
  const { error } = await client
    .from(TABLE_NAME)
    .upsert(rows, { onConflict: 'user_id,id' });

  if (error) throw error;
}

export async function deleteCloudAccount(
  client: SupabaseClient,
  userId: string,
  accountId: string
): Promise<void> {
  const { error } = await client
    .from(TABLE_NAME)
    .delete()
    .eq('user_id', userId)
    .eq('id', accountId);

  if (error) throw error;
}

function mergeById<T extends { id: string }>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of secondary) map.set(item.id, item);
  for (const item of primary) map.set(item.id, item);
  return Array.from(map.values());
}

/**
 * Merges local and cloud accounts without losing any transactions or goals.
 * When an account exists on both sides, transactions and goals are unioned by id.
 */
export function mergeAccountLists(
  local: AccountProfile[],
  cloud: AccountProfile[]
): AccountProfile[] {
  const byId = new Map<string, AccountProfile>();

  for (const c of cloud) {
    byId.set(c.id, c);
  }

  for (const l of local) {
    const existing = byId.get(l.id);
    if (!existing) {
      byId.set(l.id, l);
    } else {
      byId.set(l.id, {
        ...existing,
        name: l.name || existing.name,
        color: l.color || existing.color,
        currency: l.currency || existing.currency,
        pin: l.pin ?? existing.pin,
        transactions: mergeById(l.transactions, existing.transactions),
        goals: mergeById(l.goals, existing.goals),
      });
    }
  }

  return Array.from(byId.values());
}

export function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}
