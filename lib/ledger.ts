export type ExpenseCategory =
  | 'Daily'
  | 'Food'
  | 'Petrol'
  | 'Personal'
  | 'Shopping'
  | 'Bills'
  | 'EMI'
  | 'Other';

export type IncomeSource = 'Salary' | 'Freelance' | 'Other';

export interface Transaction {
  id: string;
  type: 'expense' | 'income';
  title: string;
  amount: number;
  category: ExpenseCategory | IncomeSource;
  date: string; // YYYY-MM-DD
  note?: string;
}

export interface EmiPaymentRecord {
  paidBy: string; // "Self" | "Bhai" | "Pitaji" | custom
  deductedFromMe: boolean;
  paidAt: string; // YYYY-MM-DD
  txId?: string;
}

export interface EmiItem {
  id: string;
  name: string;
  amount: number;
  dueDay: number; // 1..31
  /** Keyed by YYYY-MM so every month resets automatically */
  payments: Record<string, EmiPaymentRecord>;
}

export type WishPriority = 'Must' | 'Want' | 'Someday';

export interface WishItem {
  id: string;
  name: string;
  amount: number;
  priority: WishPriority;
  note?: string;
  purchasedAt?: string;
}

export interface LedgerSettings {
  openingBalance: number;
  monthlySalary: number;
  salaryDay: number; // default 7 (7th of every month)
  dailyBudget: number; // estimated daily expense (e.g. 250)
  emergencyBufferEnabled: boolean;
  emergencyBuffer: number; // optional safety cushion (default 0 / off)
}

export interface LedgerState {
  settings: LedgerSettings;
  transactions: Transaction[];
  emis: EmiItem[];
  wishlist: WishItem[];
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Daily',
  'Food',
  'Petrol',
  'Personal',
  'Shopping',
  'Bills',
  'EMI',
  'Other',
];

export const INCOME_SOURCES: IncomeSource[] = ['Salary', 'Freelance', 'Other'];

const STORAGE_KEY = 'dot_ledger:state:v1';

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function currentMonthKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

export function formatInr(n: number): string {
  const neg = n < 0 ? '-' : '';
  return `${neg}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`;
}

/** Days remaining until the next salary day (e.g. 7th of the month). */
export function daysUntilSalary(salaryDay: number, now = new Date()): number {
  const day = Math.max(1, Math.min(28, Math.floor(salaryDay || 7)));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let next = new Date(now.getFullYear(), now.getMonth(), day);
  if (next <= today) {
    next = new Date(now.getFullYear(), now.getMonth() + 1, day);
  }
  return Math.max(1, Math.round((next.getTime() - today.getTime()) / (24 * 60 * 60 * 1000)));
}

export function defaultLedgerState(): LedgerState {
  return {
    settings: {
      openingBalance: 0,
      monthlySalary: 0,
      salaryDay: 7,
      dailyBudget: 250,
      emergencyBufferEnabled: false,
      emergencyBuffer: 5000,
    },
    transactions: [],
    emis: [],
    wishlist: [],
  };
}

export function loadLedgerState(): LedgerState {
  if (typeof window === 'undefined') return defaultLedgerState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultLedgerState();
    const parsed = JSON.parse(raw) as Partial<LedgerState>;
    const def = defaultLedgerState();
    return {
      settings: { ...def.settings, ...(parsed.settings ?? {}) },
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
      emis: Array.isArray(parsed.emis) ? parsed.emis : [],
      wishlist: Array.isArray(parsed.wishlist) ? parsed.wishlist : [],
    };
  } catch {
    return defaultLedgerState();
  }
}

export function saveLedgerState(state: LedgerState) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

export interface FinancialSummary {
  monthKey: string;
  currentBalance: number;
  monthIncome: number;
  monthExpense: number;
  monthDailySpend: number;
  monthPersonalSpend: number;
  monthEmiPaidByMe: number;
  monthEmiPaidByFamily: number;
  upcomingUnpaidEmis: number;
  daysToSalary: number;
  expectedDailyReserve: number;
  activeBuffer: number;
  safeToSpend: number;
  avgDailySpend: number;
  byCategory: { category: string; amount: number; pct: number }[];
}

export function computeSummary(state: LedgerState, now = new Date()): FinancialSummary {
  const monthKey = currentMonthKey(now);

  let totalIn = 0;
  let totalOut = 0;
  let monthIncome = 0;
  let monthExpense = 0;
  let monthDailySpend = 0;
  let monthPersonalSpend = 0;
  const catMap = new Map<string, number>();

  for (const tx of state.transactions) {
    if (tx.type === 'income') {
      totalIn += tx.amount;
      if (tx.date.startsWith(monthKey)) monthIncome += tx.amount;
    } else {
      totalOut += tx.amount;
      if (tx.date.startsWith(monthKey)) {
        monthExpense += tx.amount;
        catMap.set(tx.category, (catMap.get(tx.category) ?? 0) + tx.amount);
        if (['Daily', 'Food', 'Petrol'].includes(tx.category)) monthDailySpend += tx.amount;
        if (['Personal', 'Shopping'].includes(tx.category)) monthPersonalSpend += tx.amount;
      }
    }
  }

  let upcomingUnpaidEmis = 0;
  let monthEmiPaidByMe = 0;
  let monthEmiPaidByFamily = 0;
  for (const emi of state.emis) {
    const rec = emi.payments[monthKey];
    if (!rec) {
      upcomingUnpaidEmis += emi.amount;
    } else if (rec.deductedFromMe) {
      monthEmiPaidByMe += emi.amount;
    } else {
      monthEmiPaidByFamily += emi.amount;
    }
  }

  const currentBalance = state.settings.openingBalance + totalIn - totalOut;
  const daysToSalary = daysUntilSalary(state.settings.salaryDay, now);
  const expectedDailyReserve = Math.max(0, daysToSalary * Math.max(0, state.settings.dailyBudget));
  const activeBuffer = state.settings.emergencyBufferEnabled ? Math.max(0, state.settings.emergencyBuffer) : 0;
  const safeToSpend = currentBalance - upcomingUnpaidEmis - expectedDailyReserve - activeBuffer;

  const dayOfMonth = Math.max(1, now.getDate());
  const avgDailySpend = monthExpense / dayOfMonth;

  const byCategory = [...catMap.entries()]
    .map(([category, amount]) => ({
      category,
      amount,
      pct: monthExpense > 0 ? (amount / monthExpense) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  return {
    monthKey,
    currentBalance,
    monthIncome,
    monthExpense,
    monthDailySpend,
    monthPersonalSpend,
    monthEmiPaidByMe,
    monthEmiPaidByFamily,
    upcomingUnpaidEmis,
    daysToSalary,
    expectedDailyReserve,
    activeBuffer,
    safeToSpend,
    avgDailySpend,
    byCategory,
  };
}

export interface AffordabilityVerdict {
  status: 'buy' | 'wait' | 'avoid';
  badge: string;
  reason: string;
}

export function evaluateWish(item: WishItem, summary: FinancialSummary, settings: LedgerSettings): AffordabilityVerdict {
  if (summary.safeToSpend >= item.amount) {
    const left = summary.safeToSpend - item.amount;
    return {
      status: 'buy',
      badge: 'Buy Now (Safe)',
      reason: `Lene ke baad bhi ${formatInr(left)} safe balance bachega (EMIs & daily reserve safe hain).`,
    };
  }

  const shortfall = item.amount - Math.max(0, summary.safeToSpend);
  const afterEmisOnly = summary.currentBalance - summary.upcomingUnpaidEmis;

  if (afterEmisOnly >= item.amount) {
    return {
      status: 'wait',
      badge: `Wait ${summary.daysToSalary}d (Salary ${settings.salaryDay}th)`,
      reason: `EMI safe hai, par baaki ${summary.daysToSalary} din ka daily budget tight hoga (${formatInr(shortfall)} kam). ${settings.salaryDay} tareekh ki salary ke baad lena best rahega.`,
    };
  }

  const canAfterSalary = settings.monthlySalary > 0 && summary.safeToSpend + settings.monthlySalary >= item.amount;
  if (canAfterSalary) {
    return {
      status: 'wait',
      badge: `After ${settings.salaryDay}th Salary`,
      reason: `Abhi ${formatInr(shortfall)} short hai — ${summary.daysToSalary} din baad salary aate hi easily afford ho jayega.`,
    };
  }

  return {
    status: 'avoid',
    badge: 'Not Safe Yet',
    reason: `Abhi kharidne se upcoming EMIs (${formatInr(summary.upcomingUnpaidEmis)}) ya balance negative ho jayega. ${formatInr(shortfall)} aur save karein.`,
  };
}
