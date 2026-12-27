import { CATEGORIES, CURRENCIES, EXPENSE_CATEGORIES } from '../data/categories';
import type {
  AnalysisWindow,
  CategoryBreakdownItem,
  CategoryId,
  CurrencyCode,
  InsightItem,
  Transaction,
} from '../types';

export function formatMoney(amount: number, currency: CurrencyCode, compact = false): string {
  const cfg = CURRENCIES[currency];
  if (compact && Math.abs(amount) >= 100000) {
    return new Intl.NumberFormat(cfg.locale, {
      style: 'currency',
      currency,
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(amount);
  }
  return new Intl.NumberFormat(cfg.locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function nowLocalInputValue(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export interface AnalyticsSummary {
  window: AnalysisWindow;
  windowDays: number;
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  savingsRate: number;
  monthlyAvgIncome: number;
  monthlyAvgExpense: number;
  monthlyAvgSavings: number;
  dailyBurnRate: number;
  projectedMonthEndExpense: number;
  current30Expense: number;
  prior30Expense: number;
  momExpenseDeltaPercent: number | null;
  needsTotal: number;
  wantsTotal: number;
  needsPercent: number;
  wantsPercent: number;
  categoryBreakdown: CategoryBreakdownItem[];
  cumulativeSeries: { day: number; current: number; prior: number }[];
  insights: InsightItem[];
}

export function computeAnalytics(transactions: Transaction[], window: AnalysisWindow): AnalyticsSummary {
  const now = new Date();
  const endMs = now.getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const currentStartMs = endMs - 30 * dayMs;
  const priorStartMs = endMs - 60 * dayMs;
  const windowDays = window === '1m' ? 30 : 60;
  const windowStartMs = endMs - windowDays * dayMs;
  const monthDivisor = window === '1m' ? 1 : 2;

  const inWindow = transactions.filter((t) => {
    const ms = new Date(t.date).getTime();
    return ms >= windowStartMs && ms <= endMs + dayMs;
  });

  const current30 = transactions.filter((t) => {
    const ms = new Date(t.date).getTime();
    return ms >= currentStartMs && ms <= endMs + dayMs;
  });

  const prior30 = transactions.filter((t) => {
    const ms = new Date(t.date).getTime();
    return ms >= priorStartMs && ms < currentStartMs;
  });

  const sumByType = (list: Transaction[], type: 'income' | 'expense') =>
    list.filter((t) => t.type === type).reduce((acc, t) => acc + t.amount, 0);

  const totalIncome = sumByType(inWindow, 'income');
  const totalExpense = sumByType(inWindow, 'expense');
  const netSavings = totalIncome - totalExpense;
  const savingsRate = totalIncome > 0 ? (netSavings / totalIncome) * 100 : 0;

  const monthlyAvgIncome = totalIncome / monthDivisor;
  const monthlyAvgExpense = totalExpense / monthDivisor;
  const monthlyAvgSavings = netSavings / monthDivisor;
  const dailyBurnRate = totalExpense / windowDays;
  const projectedMonthEndExpense = dailyBurnRate * 30;

  const current30Expense = sumByType(current30, 'expense');
  const prior30Expense = sumByType(prior30, 'expense');
  const momExpenseDeltaPercent =
    prior30Expense > 0 ? ((current30Expense - prior30Expense) / prior30Expense) * 100 : null;

  // Needs vs Wants
  let needsTotal = 0;
  let wantsTotal = 0;
  for (const t of inWindow) {
    if (t.type !== 'expense') continue;
    const cat = CATEGORIES[t.category] ?? CATEGORIES.other;
    if (cat.bucket === 'needs') needsTotal += t.amount;
    else wantsTotal += t.amount;
  }
  const needsPercent = totalExpense > 0 ? (needsTotal / totalExpense) * 100 : 0;
  const wantsPercent = totalExpense > 0 ? (wantsTotal / totalExpense) * 100 : 0;

  // Category Breakdown
  const categoryBreakdown: CategoryBreakdownItem[] = EXPENSE_CATEGORIES.map((cat) => {
    const curSpend = current30
      .filter((t) => t.type === 'expense' && t.category === cat.id)
      .reduce((s, t) => s + t.amount, 0);
    const prevSpend = prior30
      .filter((t) => t.type === 'expense' && t.category === cat.id)
      .reduce((s, t) => s + t.amount, 0);
    const winTotal = inWindow
      .filter((t) => t.type === 'expense' && t.category === cat.id)
      .reduce((s, t) => s + t.amount, 0);
    const momDelta = prevSpend > 0 ? ((curSpend - prevSpend) / prevSpend) * 100 : null;
    return {
      category: cat,
      currentMonthSpend: curSpend,
      previousMonthSpend: prevSpend,
      windowTotal: winTotal,
      monthlyAverage: winTotal / monthDivisor,
      sharePercent: totalExpense > 0 ? (winTotal / totalExpense) * 100 : 0,
      momDeltaPercent: momDelta,
    };
  })
    .filter((item) => item.windowTotal > 0 || item.previousMonthSpend > 0)
    .sort((a, b) => b.windowTotal - a.windowTotal);

  // Cumulative 30-day comparison series (Day 1 = 29 days ago, Day 30 = today)
  const curDaily = new Array<number>(30).fill(0);
  const prevDaily = new Array<number>(30).fill(0);

  for (const t of current30) {
    if (t.type !== 'expense') continue;
    const daysAgo = Math.floor((endMs - new Date(t.date).getTime()) / dayMs);
    const idx = Math.min(29, Math.max(0, 29 - daysAgo));
    curDaily[idx] += t.amount;
  }

  for (const t of prior30) {
    if (t.type !== 'expense') continue;
    const daysAgo = Math.floor((currentStartMs - new Date(t.date).getTime()) / dayMs);
    const idx = Math.min(29, Math.max(0, 29 - daysAgo));
    prevDaily[idx] += t.amount;
  }

  const cumulativeSeries: { day: number; current: number; prior: number }[] = [];
  let curAcc = 0;
  let prevAcc = 0;
  for (let i = 0; i < 30; i++) {
    curAcc += curDaily[i];
    prevAcc += prevDaily[i];
    cumulativeSeries.push({ day: i + 1, current: curAcc, prior: prevAcc });
  }

  // Smart Insights
  const insights: InsightItem[] = [];

  if (momExpenseDeltaPercent !== null) {
    if (momExpenseDeltaPercent > 8) {
      insights.push({
        id: 'mom-spike',
        kind: 'warning',
        title: `Spending is up ${momExpenseDeltaPercent.toFixed(1)}% vs prior 30 days`,
        detail: 'Review discretionary categories below to bring your monthly burn back in line.',
      });
    } else if (momExpenseDeltaPercent < -5) {
      insights.push({
        id: 'mom-drop',
        kind: 'positive',
        title: `Spending is down ${Math.abs(momExpenseDeltaPercent).toFixed(1)}% vs prior 30 days`,
        detail: 'Your recent expense discipline is creating extra room for your savings goals.',
      });
    }
  }

  const topSpike = [...categoryBreakdown]
    .filter((c) => c.momDeltaPercent !== null && c.momDeltaPercent > 15 && c.currentMonthSpend > 1000)
    .sort((a, b) => (b.momDeltaPercent ?? 0) - (a.momDeltaPercent ?? 0))[0];

  if (topSpike) {
    insights.push({
      id: 'cat-spike',
      kind: 'warning',
      title: `${topSpike.category.label} jumped +${topSpike.momDeltaPercent?.toFixed(0)}%`,
      detail: `Highest growth category compared to the prior 30-day window.`,
    });
  }

  if (totalIncome > 0) {
    const wantsShareOfIncome = (wantsTotal / monthDivisor / monthlyAvgIncome) * 100;
    if (wantsShareOfIncome > 30) {
      insights.push({
        id: 'wants-ratio',
        kind: 'info',
        title: `Wants are ${wantsShareOfIncome.toFixed(0)}% of income (50/30/20 target: 30%)`,
        detail: 'Trimming dining, shopping, or leisure is your fastest lever to boost savings.',
      });
    } else if (savingsRate >= 20) {
      insights.push({
        id: 'savings-healthy',
        kind: 'positive',
        title: `Strong ${savingsRate.toFixed(1)}% savings rate`,
        detail: 'You are beating the 20% savings benchmark. Consider automating transfers to your top goal.',
      });
    }
  }

  if (insights.length === 0) {
    insights.push({
      id: 'steady',
      kind: 'info',
      title: 'Steady cashflow across your selected window',
      detail: 'Add live expenses or adjust category sliders in the Savings Plan tab to model faster targets.',
    });
  }

  return {
    window,
    windowDays,
    totalIncome,
    totalExpense,
    netSavings,
    savingsRate,
    monthlyAvgIncome,
    monthlyAvgExpense,
    monthlyAvgSavings,
    dailyBurnRate,
    projectedMonthEndExpense,
    current30Expense,
    prior30Expense,
    momExpenseDeltaPercent,
    needsTotal,
    wantsTotal,
    needsPercent,
    wantsPercent,
    categoryBreakdown,
    cumulativeSeries,
    insights: insights.slice(0, 3),
  };
}

export function buildSuggestedCuts(
  breakdown: CategoryBreakdownItem[],
  monthlyGap: number
): Record<CategoryId, number> {
  const cuts = {} as Record<CategoryId, number>;
  if (monthlyGap <= 0) return cuts;

  // Prioritize 'wants' categories first, then flexible 'needs' (groceries/transport)
  const candidates = [...breakdown].sort((a, b) => {
    const aScore = (a.category.bucket === 'wants' ? 2 : 1) * a.monthlyAverage;
    const bScore = (b.category.bucket === 'wants' ? 2 : 1) * b.monthlyAverage;
    return bScore - aScore;
  });

  let remainingGap = monthlyGap;
  for (const item of candidates) {
    if (remainingGap <= 0) break;
    if (item.category.id === 'housing' || item.category.id === 'utilities') continue;
    const maxCutPct = item.category.bucket === 'wants' ? 35 : 15;
    const neededPct = Math.ceil((remainingGap / Math.max(1, item.monthlyAverage)) * 100);
    const chosenPct = Math.min(maxCutPct, Math.max(5, Math.ceil(neededPct / 5) * 5));
    const saved = (item.monthlyAverage * chosenPct) / 100;
    if (saved > 0) {
      cuts[item.category.id] = chosenPct;
      remainingGap -= saved;
    }
  }
  return cuts;
}

export function exportTransactionsCsv(transactions: Transaction[]): string {
  const header = 'date,type,category,amount,method,note';
  const rows = transactions.map((t) => {
    const safeNote = `"${(t.note || '').replace(/"/g, '""')}"`;
    return `${t.date},${t.type},${t.category},${t.amount},${t.method},${safeNote}`;
  });
  return [header, ...rows].join('\n');
}

export function parseTransactionsCsv(csvText: string): Transaction[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const results: Transaction[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    const cols: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cols.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cols.push(current.trim());

    if (cols.length < 4) continue;
    const [rawDate, rawType, rawCat, rawAmount, rawMethod, rawNote] = cols;
    const amount = Number(rawAmount.replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const type = rawType?.toLowerCase() === 'income' ? 'income' : 'expense';
    const catKey = (rawCat?.toLowerCase() as CategoryId) in CATEGORIES ? (rawCat.toLowerCase() as CategoryId) : type === 'income' ? 'salary' : 'other';
    const method = (['UPI', 'Card', 'Bank', 'Cash'].includes(rawMethod) ? rawMethod : 'UPI') as Transaction['method'];
    const parsedDate = Number.isNaN(new Date(rawDate).getTime()) ? nowLocalInputValue() : rawDate;

    results.push({
      id: `csv-${Date.now()}-${i}`,
      date: parsedDate,
      type,
      category: catKey,
      amount,
      method,
      note: rawNote || CATEGORIES[catKey].label,
    });
  }
  return results;
}
