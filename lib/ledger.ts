export type ExpenseCategory =
  | 'Daily'
  | 'Food'
  | 'Petrol'
  | 'Personal'
  | 'Shopping'
  | 'Recharge'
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
  unplanned?: boolean;
}

export interface RechargeRecord {
  id: string;
  planLabel: string; // e.g. "1-Month Plan" | "3-Month Plan" | "Custom"
  amount: number;
  validityDays: number;
  date: string; // YYYY-MM-DD
  nextDueDate: string; // YYYY-MM-DD
  txId?: string;
}

export interface LedgerSettings {
  openingBalance: number;
  monthlySalary: number;
  salaryDay: number; // default 7 (7th of every month)
  dailyBudget: number;
  emergencyBufferEnabled: boolean;
  emergencyBuffer: number;
  rechargeMonthlyPrice: number;
  rechargeMonthlyDays: number;
  recharge3MonthPrice: number;
  recharge3MonthDays: number;
}

export interface LedgerState {
  settings: LedgerSettings;
  transactions: Transaction[];
  emis: EmiItem[];
  wishlist: WishItem[];
  recharges: RechargeRecord[];
  updatedAt?: number;
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Daily',
  'Food',
  'Petrol',
  'Personal',
  'Shopping',
  'Recharge',
  'Bills',
  'EMI',
  'Other',
];

export const INCOME_SOURCES: IncomeSource[] = ['Salary', 'Freelance', 'Other'];

const STORAGE_KEY = 'dot_ledger:state:v1';

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00`).getTime();
  const b = new Date(`${toIso}T00:00:00`).getTime();
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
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
      dailyBudget: 0,
      emergencyBufferEnabled: false,
      emergencyBuffer: 0,
      rechargeMonthlyPrice: 0,
      rechargeMonthlyDays: 28,
      recharge3MonthPrice: 0,
      recharge3MonthDays: 84,
    },
    transactions: [],
    emis: [],
    wishlist: [],
    recharges: [],
  };
}

export function normalizeLedgerState(raw: Partial<LedgerState> | null | undefined): LedgerState {
  const def = defaultLedgerState();
  if (!raw || typeof raw !== 'object') return def;
  const settings = { ...def.settings, ...(raw.settings ?? {}) };
  const transactions = Array.isArray(raw.transactions) ? raw.transactions : [];
  const emis = Array.isArray(raw.emis) ? raw.emis : [];
  const wishlist = Array.isArray(raw.wishlist) ? raw.wishlist : [];
  const recharges = Array.isArray(raw.recharges) ? raw.recharges : [];

  // Auto-clean untouched legacy defaults for users who haven't entered any data yet
  const isFreshAccount =
    settings.openingBalance === 0 &&
    settings.monthlySalary === 0 &&
    transactions.length === 0 &&
    emis.length === 0 &&
    wishlist.length === 0 &&
    recharges.length === 0;

  if (isFreshAccount) {
    if (settings.dailyBudget === 250) settings.dailyBudget = 0;
    if (settings.emergencyBuffer === 5000 && !settings.emergencyBufferEnabled) settings.emergencyBuffer = 0;
    if (settings.rechargeMonthlyPrice === 299) settings.rechargeMonthlyPrice = 0;
    if (settings.recharge3MonthPrice === 799) settings.recharge3MonthPrice = 0;
  }

  return {
    settings,
    transactions,
    emis,
    wishlist,
    recharges,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
  };
}

export function hasLedgerContent(state: LedgerState): boolean {
  return (
    state.settings.openingBalance > 0 ||
    state.settings.monthlySalary > 0 ||
    state.transactions.length > 0 ||
    state.emis.length > 0 ||
    state.wishlist.length > 0 ||
    state.recharges.length > 0
  );
}

export function loadLedgerState(): LedgerState {
  if (typeof window === 'undefined') return defaultLedgerState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultLedgerState();
    const parsed = JSON.parse(raw) as Partial<LedgerState>;
    return normalizeLedgerState(parsed);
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

export interface RangeReport {
  from: string;
  to: string;
  days: number;
  income: number;
  expense: number;
  netSavings: number;
  dailySpend: number;
  personalSpend: number;
  rechargeSpend: number;
  emiPaidByMe: number;
  emiPaidByOthers: { name: string; amount: number; count: number }[];
  totalEmiByFamily: number;
  avgPerDay: number;
  byCategory: { category: string; amount: number; pct: number }[];
  transactions: Transaction[];
  guidance: string[];
}

export function computeRangeReport(state: LedgerState, from: string, to: string): RangeReport {
  const txs = state.transactions.filter((t) => t.date >= from && t.date <= to);
  let income = 0;
  let expense = 0;
  let dailySpend = 0;
  let personalSpend = 0;
  let rechargeSpend = 0;
  let emiPaidByMe = 0;
  const catMap = new Map<string, number>();

  for (const t of txs) {
    if (t.type === 'income') {
      income += t.amount;
    } else {
      expense += t.amount;
      catMap.set(t.category, (catMap.get(t.category) ?? 0) + t.amount);
      if (['Daily', 'Food', 'Petrol'].includes(t.category)) dailySpend += t.amount;
      if (['Personal', 'Shopping'].includes(t.category)) personalSpend += t.amount;
      if (t.category === 'Recharge') rechargeSpend += t.amount;
      if (t.category === 'EMI') emiPaidByMe += t.amount;
    }
  }

  // Count EMIs paid by Bhai / Pitaji / Family within [from, to]
  const familyMap = new Map<string, { amount: number; count: number }>();
  for (const emi of state.emis) {
    for (const rec of Object.values(emi.payments)) {
      if (rec.paidAt >= from && rec.paidAt <= to && !rec.deductedFromMe) {
        const cur = familyMap.get(rec.paidBy) ?? { amount: 0, count: 0 };
        cur.amount += emi.amount;
        cur.count += 1;
        familyMap.set(rec.paidBy, cur);
      }
    }
  }
  const emiPaidByOthers = [...familyMap.entries()]
    .map(([name, v]) => ({ name, amount: v.amount, count: v.count }))
    .sort((a, b) => b.amount - a.amount);
  const totalEmiByFamily = emiPaidByOthers.reduce((s, x) => s + x.amount, 0);

  const days = Math.max(1, daysBetween(from, to) + 1);
  const avgPerDay = expense / days;
  const byCategory = [...catMap.entries()]
    .map(([category, amount]) => ({
      category,
      amount,
      pct: expense > 0 ? (amount / expense) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const guidance: string[] = [];
  if (expense > 0) {
    const personalPct = Math.round((personalSpend / expense) * 100);
    if (personalPct >= 35) {
      guidance.push(
        `Personal & Shopping spend ${personalPct}% (${formatInr(personalSpend)}) hai — isko 20–25% ke andar rakhne se wishlist items jaldi safe honge.`,
      );
    } else if (personalSpend > 0) {
      guidance.push(`Personal spend control mein hai (${personalPct}% · ${formatInr(personalSpend)}).`);
    }
    if (state.settings.dailyBudget > 0 && avgPerDay > state.settings.dailyBudget) {
      guidance.push(
        `Aapka daily average (${formatInr(avgPerDay)}/day) aapke set budget (${formatInr(state.settings.dailyBudget)}/day) se ${formatInr(avgPerDay - state.settings.dailyBudget)}/day zyada chal raha hai.`,
      );
    } else if (state.settings.dailyBudget > 0) {
      guidance.push(`Daily average (${formatInr(avgPerDay)}/day) aapke ${formatInr(state.settings.dailyBudget)}/day budget ke andar hai.`);
    }
  }
  if (totalEmiByFamily > 0) {
    const who = emiPaidByOthers.map((x) => `${x.name} (${formatInr(x.amount)})`).join(', ');
    guidance.push(`Is period mein family ne ${formatInr(totalEmiByFamily)} ki EMIs cover ki: ${who}.`);
  }
  if (income > 0) {
    const saveRate = Math.round(((income - expense) / income) * 100);
    guidance.push(
      saveRate >= 20
        ? `Great savings rate: ${saveRate}% (${formatInr(income - expense)} net saved).`
        : `Savings rate ${saveRate}% hai — next cycle mein kam se kam 20% save karne ka target rakhein.`,
    );
  }
  if (guidance.length === 0) {
    guidance.push('Is date range mein expenses aur EMIs log hone par yahan automatic personalized money guidance dikhegi.');
  }

  return {
    from,
    to,
    days,
    income,
    expense,
    netSavings: income - expense,
    dailySpend,
    personalSpend,
    rechargeSpend,
    emiPaidByMe,
    emiPaidByOthers,
    totalEmiByFamily,
    avgPerDay,
    byCategory,
    transactions: txs,
    guidance,
  };
}

export function rangeReportToCsv(r: RangeReport): string {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [
    ['Ledger Report', `${r.from} to ${r.to}`].map(esc).join(','),
    ['Total Income', r.income].map(esc).join(','),
    ['Total Spent', r.expense].map(esc).join(','),
    ['Daily Spend', r.dailySpend].map(esc).join(','),
    ['Personal & Shopping', r.personalSpend].map(esc).join(','),
    ['Phone Recharges', r.rechargeSpend].map(esc).join(','),
    ['EMIs Paid by Me', r.emiPaidByMe].map(esc).join(','),
    ...r.emiPaidByOthers.map((f) => [`EMI Paid by ${f.name}`, f.amount].map(esc).join(',')),
    '',
    ['Date', 'Type', 'Title', 'Category', 'Amount (INR)', 'Note'].map(esc).join(','),
    ...r.transactions.map((t) => [t.date, t.type, t.title, t.category, t.amount, t.note ?? ''].map(esc).join(',')),
  ];
  return lines.join('\n');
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
