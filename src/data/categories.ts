import type {
  AccountProfile,
  CategoryId,
  CategoryMeta,
  CurrencyCode,
  SavingsGoal,
  Transaction,
} from '../types';

export const ACCOUNT_COLORS = [
  '#0E7C5B',
  '#1E3A5F',
  '#C77D1A',
  '#C94A38',
  '#2D6A73',
  '#7C5A86',
  '#B56345',
];

export const CURRENCIES: Record<CurrencyCode, { symbol: string; locale: string; label: string }> = {
  INR: { symbol: '₹', locale: 'en-IN', label: 'INR (₹)' },
  USD: { symbol: '$', locale: 'en-US', label: 'USD ($)' },
  EUR: { symbol: '€', locale: 'de-DE', label: 'EUR (€)' },
  GBP: { symbol: '£', locale: 'en-GB', label: 'GBP (£)' },
};

export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  housing: {
    id: 'housing',
    label: 'Housing & Rent',
    shortLabel: 'Housing',
    bucket: 'needs',
    color: '#1E3A5F',
  },
  groceries: {
    id: 'groceries',
    label: 'Groceries',
    shortLabel: 'Groceries',
    bucket: 'needs',
    color: '#0E7C5B',
  },
  utilities: {
    id: 'utilities',
    label: 'Utilities & Bills',
    shortLabel: 'Utilities',
    bucket: 'needs',
    color: '#2D6A73',
  },
  transport: {
    id: 'transport',
    label: 'Transport & Fuel',
    shortLabel: 'Transport',
    bucket: 'needs',
    color: '#4E6B8A',
  },
  health: {
    id: 'health',
    label: 'Health & Fitness',
    shortLabel: 'Health',
    bucket: 'needs',
    color: '#3B8A75',
  },
  dining: {
    id: 'dining',
    label: 'Food & Dining',
    shortLabel: 'Dining',
    bucket: 'wants',
    color: '#C77D1A',
  },
  shopping: {
    id: 'shopping',
    label: 'Shopping & Lifestyle',
    shortLabel: 'Shopping',
    bucket: 'wants',
    color: '#C94A38',
  },
  subscriptions: {
    id: 'subscriptions',
    label: 'Subscriptions',
    shortLabel: 'Subs',
    bucket: 'wants',
    color: '#7C5A86',
  },
  entertainment: {
    id: 'entertainment',
    label: 'Entertainment & Travel',
    shortLabel: 'Leisure',
    bucket: 'wants',
    color: '#B56345',
  },
  other: {
    id: 'other',
    label: 'Other Expenses',
    shortLabel: 'Other',
    bucket: 'wants',
    color: '#6E7681',
  },
  salary: {
    id: 'salary',
    label: 'Salary & Paycheck',
    shortLabel: 'Salary',
    bucket: 'income',
    color: '#0E7C5B',
  },
  freelance: {
    id: 'freelance',
    label: 'Freelance & Bonus',
    shortLabel: 'Freelance',
    bucket: 'income',
    color: '#1E6B52',
  },
};

export const EXPENSE_CATEGORIES = Object.values(CATEGORIES).filter((c) => c.bucket !== 'income');
export const INCOME_CATEGORIES = Object.values(CATEGORIES).filter((c) => c.bucket === 'income');

function daysAgoIso(daysAgo: number, hour = 12, minute = 0): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, minute, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function createSampleTransactions(): Transaction[] {
  const seed: Omit<Transaction, 'id'>[] = [
    // Current 30 days (Month 1 - Recent)
    { type: 'income', amount: 72000, category: 'salary', note: 'Monthly Salary Credit', date: daysAgoIso(26, 10, 15), method: 'Bank' },
    { type: 'income', amount: 8500, category: 'freelance', note: 'UI Consulting Sprint', date: daysAgoIso(12, 16, 40), method: 'Bank' },
    { type: 'expense', amount: 18500, category: 'housing', note: 'Apartment Rent', date: daysAgoIso(25, 9, 30), method: 'Bank' },
    { type: 'expense', amount: 2450, category: 'utilities', note: 'Electricity & Fiber Internet', date: daysAgoIso(23, 14, 10), method: 'UPI' },
    { type: 'expense', amount: 3120, category: 'groceries', note: 'Weekly Fresh Market & Staples', date: daysAgoIso(24, 18, 20), method: 'UPI' },
    { type: 'expense', amount: 1850, category: 'dining', note: 'Weekend Dinner with Friends', date: daysAgoIso(21, 21, 15), method: 'Card' },
    { type: 'expense', amount: 1200, category: 'transport', note: 'Metro Pass & Cab Rides', date: daysAgoIso(20, 8, 50), method: 'UPI' },
    { type: 'expense', amount: 799, category: 'subscriptions', note: 'Cloud Storage & Music', date: daysAgoIso(19, 11, 0), method: 'Card' },
    { type: 'expense', amount: 4600, category: 'shopping', note: 'Running Shoes & Apparel', date: daysAgoIso(17, 17, 45), method: 'Card' },
    { type: 'expense', amount: 2890, category: 'groceries', note: 'Supermarket Restock', date: daysAgoIso(15, 19, 10), method: 'UPI' },
    { type: 'expense', amount: 1450, category: 'dining', note: 'Lunch & Coffee Runs', date: daysAgoIso(14, 13, 25), method: 'UPI' },
    { type: 'expense', amount: 1600, category: 'health', note: 'Gym Membership & Vitamins', date: daysAgoIso(13, 7, 40), method: 'Card' },
    { type: 'expense', amount: 2200, category: 'entertainment', note: 'Concert Tickets & Snacks', date: daysAgoIso(10, 20, 5), method: 'UPI' },
    { type: 'expense', amount: 1650, category: 'transport', note: 'Fuel Refill', date: daysAgoIso(8, 9, 15), method: 'Card' },
    { type: 'expense', amount: 2640, category: 'groceries', note: 'Organic Produce & Dairy', date: daysAgoIso(6, 17, 50), method: 'UPI' },
    { type: 'expense', amount: 2150, category: 'dining', note: 'Team Lunch & Takeout', date: daysAgoIso(4, 14, 5), method: 'UPI' },
    { type: 'expense', amount: 1890, category: 'shopping', note: 'Desk Accessories', date: daysAgoIso(3, 16, 20), method: 'Card' },
    { type: 'expense', amount: 649, category: 'subscriptions', note: 'Streaming Bundle', date: daysAgoIso(2, 10, 0), method: 'Card' },
    { type: 'expense', amount: 980, category: 'dining', note: 'Cafe & Evening Snacks', date: daysAgoIso(1, 18, 30), method: 'UPI' },
    { type: 'expense', amount: 1420, category: 'groceries', note: 'Fresh Fruits & Bread', date: daysAgoIso(0, 10, 15), method: 'UPI' },

    // Prior 30 days (Month 2 - Days 31..59 ago)
    { type: 'income', amount: 72000, category: 'salary', note: 'Monthly Salary Credit', date: daysAgoIso(56, 10, 10), method: 'Bank' },
    { type: 'expense', amount: 18500, category: 'housing', note: 'Apartment Rent', date: daysAgoIso(55, 9, 25), method: 'Bank' },
    { type: 'expense', amount: 2280, category: 'utilities', note: 'Electricity & Mobile Plan', date: daysAgoIso(53, 13, 45), method: 'UPI' },
    { type: 'expense', amount: 2950, category: 'groceries', note: 'Monthly Pantry Staples', date: daysAgoIso(52, 18, 0), method: 'UPI' },
    { type: 'expense', amount: 1350, category: 'transport', note: 'Fuel & Tolls', date: daysAgoIso(49, 8, 40), method: 'Card' },
    { type: 'expense', amount: 799, category: 'subscriptions', note: 'Cloud Storage & Music', date: daysAgoIso(48, 11, 0), method: 'Card' },
    { type: 'expense', amount: 1400, category: 'dining', note: 'Weekend Brunch', date: daysAgoIso(46, 12, 30), method: 'UPI' },
    { type: 'expense', amount: 3200, category: 'shopping', note: 'Home Kitchen Essentials', date: daysAgoIso(44, 16, 15), method: 'Card' },
    { type: 'expense', amount: 2740, category: 'groceries', note: 'Weekly Groceries', date: daysAgoIso(42, 19, 0), method: 'UPI' },
    { type: 'expense', amount: 1600, category: 'health', note: 'Gym Membership', date: daysAgoIso(41, 7, 30), method: 'Card' },
    { type: 'expense', amount: 1750, category: 'entertainment', note: 'Movie Night & Bowling', date: daysAgoIso(39, 20, 30), method: 'UPI' },
    { type: 'expense', amount: 1120, category: 'dining', note: 'Weekday Takeout', date: daysAgoIso(37, 20, 15), method: 'UPI' },
    { type: 'expense', amount: 1480, category: 'transport', note: 'Cab & Fuel', date: daysAgoIso(35, 9, 50), method: 'UPI' },
    { type: 'expense', amount: 2510, category: 'groceries', note: 'Fresh Produce & Snacks', date: daysAgoIso(33, 17, 40), method: 'UPI' },
    { type: 'expense', amount: 649, category: 'subscriptions', note: 'Streaming Bundle', date: daysAgoIso(32, 10, 0), method: 'Card' },
    { type: 'expense', amount: 1150, category: 'dining', note: 'Dinner Out', date: daysAgoIso(31, 21, 0), method: 'Card' },
  ];

  return seed.map((item, idx) => ({
    ...item,
    id: `sample-${idx + 1}`,
  }));
}

export function createDefaultGoals(): SavingsGoal[] {
  return [
    {
      id: 'goal-emergency',
      name: '6-Month Emergency Buffer',
      targetAmount: 180000,
      savedAmount: 54000,
      targetMonths: 5,
      createdAt: daysAgoIso(15, 10, 0),
    },
    {
      id: 'goal-travel',
      name: 'Autumn Mountain Trip',
      targetAmount: 45000,
      savedAmount: 12000,
      targetMonths: 3,
      createdAt: daysAgoIso(8, 15, 0),
    },
  ];
}

export function createAccountProfile(params: {
  id?: string;
  name: string;
  color: string;
  currency: CurrencyCode;
  pin?: string;
  withSampleData?: boolean;
  transactions?: Transaction[];
  goals?: SavingsGoal[];
}): AccountProfile {
  return {
    id: params.id ?? `acct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: params.name.trim(),
    color: params.color,
    currency: params.currency,
    pin: params.pin?.trim() || undefined,
    createdAt: new Date().toISOString(),
    transactions:
      params.transactions ?? (params.withSampleData ? createSampleTransactions() : []),
    goals: params.goals ?? (params.withSampleData ? createDefaultGoals() : []),
  };
}

