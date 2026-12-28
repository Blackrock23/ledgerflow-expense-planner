export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export type TransactionType = 'expense' | 'income';

export type AnalysisWindow = '1m' | '2m';

export type BucketType = 'needs' | 'wants' | 'income';

export type CategoryId =
  | 'housing'
  | 'groceries'
  | 'dining'
  | 'transport'
  | 'utilities'
  | 'shopping'
  | 'subscriptions'
  | 'health'
  | 'entertainment'
  | 'salary'
  | 'freelance'
  | 'other';

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  bucket: BucketType;
  color: string;
  shortLabel: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: CategoryId;
  note: string;
  date: string; // ISO string YYYY-MM-DDTHH:mm
  method: 'UPI' | 'Card' | 'Bank' | 'Cash';
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  savedAmount: number;
  targetMonths: number;
  createdAt: string;
}

export interface CategoryBreakdownItem {
  category: CategoryMeta;
  currentMonthSpend: number;
  previousMonthSpend: number;
  windowTotal: number;
  monthlyAverage: number;
  sharePercent: number;
  momDeltaPercent: number | null;
}

export interface InsightItem {
  id: string;
  kind: 'warning' | 'positive' | 'info';
  title: string;
  detail: string;
}

export interface AccountProfile {
  id: string;
  name: string;
  color: string;
  currency: CurrencyCode;
  pin?: string;
  createdAt: string;
  transactions: Transaction[];
  goals: SavingsGoal[];
}

