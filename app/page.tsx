'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  LayoutDashboard,
  Menu,
  Moon,
  Plus,
  ReceiptText,
  RefreshCw,
  Settings,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { defineAskDobal } from '@dot-workspace/ask-dobal';
import { createDotIdClient, type DotSession } from '@dot-workspace/dot-id';
import {
  isCloudSyncConfigured,
  pushLedgerToCloud,
  syncLedgerWithCloud,
  type SyncStatus,
} from '@/lib/cloud-sync';
import {
  EXPENSE_CATEGORIES,
  INCOME_SOURCES,
  addDaysIso,
  computeRangeReport,
  computeSummary,
  daysBetween,
  defaultLedgerState,
  evaluateWish,
  formatInr,
  loadLedgerState,
  normalizeLedgerState,
  rangeReportToCsv,
  saveLedgerState,
  todayIso,
  uid,
  type EmiItem,
  type ExpenseCategory,
  type IncomeSource,
  type LedgerState,
  type RechargeRecord,
  type WishItem,
  type WishPriority,
} from '@/lib/ledger';

type Tab = 'dashboard' | 'transactions' | 'wishlist' | 'emis' | 'reports' | 'settings';
type ReportPreset = 'weekly' | 'monthly' | 'last-month' | 'custom';

function getPresetRange(preset: ReportPreset): { from: string; to: string } {
  const now = new Date();
  const today = todayIso();
  if (preset === 'weekly') {
    return { from: addDaysIso(today, -6), to: today };
  }
  if (preset === 'last-month') {
    const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const last = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
  }
  // monthly (current month)
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  return { from: first.toISOString().slice(0, 10), to: today };
}

export default function LedgerHome() {
  const [state, setRawState] = useState<LedgerState>(defaultLedgerState);
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [dotSession, setDotSession] = useState<DotSession | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('offline');
  const [syncError, setSyncError] = useState<string>('');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [txFilter, setTxFilter] = useState<'all' | 'expense' | 'income'>('all');

  const dirtyRef = useRef(false);
  const stateRef = useRef(state);
  stateRef.current = state;

  const setState = useCallback(
    (updater: LedgerState | ((prev: LedgerState) => LedgerState)) => {
      dirtyRef.current = true;
      setRawState((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        return { ...next, updatedAt: Date.now() };
      });
    },
    [],
  );

  // Quick Add Transaction Modal
  const [txModal, setTxModal] = useState<'expense' | 'income' | null>(null);
  const [txTitle, setTxTitle] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState<ExpenseCategory | IncomeSource>('Daily');
  const [txDate, setTxDate] = useState(todayIso());

  // Direct / Unplanned Purchase Modal (for items not in wishlist)
  const [directBuyOpen, setDirectBuyOpen] = useState(false);
  const [directBuyName, setDirectBuyName] = useState('');
  const [directBuyAmount, setDirectBuyAmount] = useState('');
  const [directBuyDate, setDirectBuyDate] = useState(todayIso());
  const [directBuyNote, setDirectBuyNote] = useState('');

  // Wishlist form
  const [wishName, setWishName] = useState('');
  const [wishAmount, setWishAmount] = useState('');
  const [wishPriority, setWishPriority] = useState<WishPriority>('Want');
  const [wishNote, setWishNote] = useState('');

  // EMI form
  const [emiName, setEmiName] = useState('');
  const [emiAmount, setEmiAmount] = useState('');
  const [emiDay, setEmiDay] = useState('5');

  // EMI Manual Complete Modal ("Paid By: Self / Bhai / Pitaji / Custom")
  const [payingEmi, setPayingEmi] = useState<EmiItem | null>(null);
  const [paidByChoice, setPaidByChoice] = useState<'Self' | 'Bhai' | 'Pitaji' | 'Other'>('Self');
  const [paidByCustom, setPaidByCustom] = useState('');
  const [deductFromMe, setDeductFromMe] = useState(true);

  // Manual Custom Recharge inputs
  const [customRechAmt, setCustomRechAmt] = useState('');
  const [customRechDays, setCustomRechDays] = useState('28');

  // Reports state (Weekly / Monthly / Last Month / Custom Range)
  const [reportPreset, setReportPreset] = useState<ReportPreset>('monthly');
  const [rangeFrom, setRangeFrom] = useState(() => getPresetRange('monthly').from);
  const [rangeTo, setRangeTo] = useState(() => getPresetRange('monthly').to);

  const dotClient = useMemo(() => createDotIdClient({ appId: 'ledger' }), []);

  useEffect(() => {
    setRawState(loadLedgerState());
    setHydrated(true);
    const savedTheme = window.localStorage.getItem('dot_ledger:theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      setTheme(savedTheme);
      document.documentElement.setAttribute('data-theme', savedTheme);
    }
    defineAskDobal();
    setDotSession(dotClient.getSession());
    const unsub = dotClient.onAuthChange(setDotSession);
    dotClient.consumeCallback().then(setDotSession);
    return unsub;
  }, [dotClient]);

  useEffect(() => {
    if (hydrated) saveLedgerState(state);
  }, [state, hydrated]);

  const runCloudSync = useCallback(async (session: DotSession | null) => {
    if (!session) {
      setSyncStatus('offline');
      setSyncError('');
      return;
    }
    if (!isCloudSyncConfigured()) {
      setSyncStatus('unconfigured');
      setSyncError('');
      return;
    }
    setSyncStatus('syncing');
    setSyncError('');
    const result = await syncLedgerWithCloud(session, stateRef.current);
    setSyncStatus(result.status);
    setSyncError(result.error || '');
    if (result.status === 'synced') {
      dirtyRef.current = false;
      setLastSyncedAt(
        new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      );
      if (result.direction === 'pulled') {
        setRawState(result.state);
        saveLedgerState(result.state);
      } else if (result.direction === 'pushed') {
        setRawState(result.state);
        saveLedgerState(result.state);
      }
    }
  }, []);

  // Initial sync on sign-in / hydration
  useEffect(() => {
    if (!hydrated) return;
    runCloudSync(dotSession);
  }, [hydrated, dotSession, runCloudSync]);

  // Debounced auto-push whenever local state changes while signed in
  useEffect(() => {
    if (!hydrated || !dotSession || !dirtyRef.current || !isCloudSyncConfigured()) return;
    setSyncStatus('syncing');
    const timer = window.setTimeout(async () => {
      const res = await pushLedgerToCloud(dotSession, stateRef.current);
      if (res.ok) {
        dirtyRef.current = false;
        setSyncStatus('synced');
        setSyncError('');
        setLastSyncedAt(
          new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
        );
      } else {
        setSyncStatus(res.setupRequired ? 'setup-required' : 'error');
        setSyncError(res.error || 'Sync failed');
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [state, hydrated, dotSession]);

  // Auto-pull when user returns to tab (e.g. after logging on phone)
  useEffect(() => {
    if (!dotSession || !isCloudSyncConfigured()) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !dirtyRef.current) {
        runCloudSync(dotSession);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [dotSession, runCloudSync]);

  function exportJsonBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledger-backup-${todayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJsonBackup(file: File | null) {
    if (!file) return;
    file.text().then((txt) => {
      try {
        const parsed = JSON.parse(txt) as Partial<LedgerState>;
        setState(normalizeLedgerState(parsed));
      } catch {
        // ignore invalid json
      }
    });
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    window.localStorage.setItem('dot_ledger:theme', next);
  }

  const summary = useMemo(() => computeSummary(state), [state]);
  const report = useMemo(() => computeRangeReport(state, rangeFrom, rangeTo), [state, rangeFrom, rangeTo]);

  const latestRecharge = state.recharges[0] ?? null;
  const rechargeDaysLeft = latestRecharge ? daysBetween(todayIso(), latestRecharge.nextDueDate) : null;

  const askContext = useMemo(() => {
    const activeWishes = state.wishlist
      .filter((w) => !w.purchasedAt)
      .slice(0, 6)
      .map((w) => `${w.name} (${formatInr(w.amount)}, ${w.priority})`)
      .join(', ');
    const unpaidEmis = state.emis
      .filter((e) => !e.payments[summary.monthKey])
      .map((e) => `${e.name} ${formatInr(e.amount)} on ${e.dueDay}th`)
      .join(', ');
    const familyBreakdown = report.emiPaidByOthers.map((f) => `${f.name}: ${formatInr(f.amount)}`).join(', ');
    return [
      `Balance: ${formatInr(summary.currentBalance)} | Safe-to-Spend: ${formatInr(summary.safeToSpend)}`,
      `Salary: ${formatInr(state.settings.monthlySalary)} on ${state.settings.salaryDay}th (${summary.daysToSalary} days left)`,
      `This month spent: ${formatInr(summary.monthExpense)} (Daily: ${formatInr(summary.monthDailySpend)}, Personal: ${formatInr(summary.monthPersonalSpend)})`,
      `Upcoming EMIs: ${unpaidEmis || 'None'} | Family EMIs in report range: ${familyBreakdown || 'None'}`,
      `Latest Phone Recharge: ${latestRecharge ? `${latestRecharge.planLabel} ${formatInr(latestRecharge.amount)} (next due ${latestRecharge.nextDueDate})` : 'None'}`,
      `Wishlist: ${activeWishes || 'Empty'}`,
    ].join('\n');
  }, [state, summary, report, latestRecharge]);

  function selectReportPreset(preset: ReportPreset) {
    setReportPreset(preset);
    if (preset !== 'custom') {
      const r = getPresetRange(preset);
      setRangeFrom(r.from);
      setRangeTo(r.to);
    }
  }

  function openTxModal(kind: 'expense' | 'income') {
    setTxModal(kind);
    setTxTitle('');
    setTxAmount('');
    setTxCategory(kind === 'expense' ? 'Daily' : 'Salary');
    setTxDate(todayIso());
  }

  function submitTx(e: FormEvent) {
    e.preventDefault();
    const amount = Number(txAmount);
    if (!txModal || !Number.isFinite(amount) || amount <= 0) return;
    const title = txTitle.trim() || String(txCategory);
    setState((prev) => ({
      ...prev,
      transactions: [
        { id: uid('tx'), type: txModal, title, amount, category: txCategory, date: txDate },
        ...prev.transactions,
      ],
    }));
    setTxModal(null);
  }

  function submitDirectPurchase(e: FormEvent) {
    e.preventDefault();
    const amount = Number(directBuyAmount);
    if (!directBuyName.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const item: WishItem = {
      id: uid('wish'),
      name: directBuyName.trim(),
      amount,
      priority: 'Want',
      note: directBuyNote.trim() || 'Direct purchase (not in wishlist)',
      purchasedAt: directBuyDate,
      unplanned: true,
    };
    setState((prev) => ({
      ...prev,
      wishlist: [item, ...prev.wishlist],
      transactions: [
        {
          id: uid('tx'),
          type: 'expense',
          title: item.name,
          amount,
          category: 'Shopping',
          date: directBuyDate,
          note: directBuyNote.trim() || 'Direct purchase',
        },
        ...prev.transactions,
      ],
    }));
    setDirectBuyName('');
    setDirectBuyAmount('');
    setDirectBuyNote('');
    setDirectBuyDate(todayIso());
    setDirectBuyOpen(false);
  }

  function deleteTx(id: string) {
    setState((prev) => ({
      ...prev,
      transactions: prev.transactions.filter((t) => t.id !== id),
    }));
  }

  function addWish(e: FormEvent) {
    e.preventDefault();
    const amount = Number(wishAmount);
    if (!wishName.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const item: WishItem = {
      id: uid('wish'),
      name: wishName.trim(),
      amount,
      priority: wishPriority,
      note: wishNote.trim() || undefined,
    };
    setState((prev) => ({ ...prev, wishlist: [item, ...prev.wishlist] }));
    setWishName('');
    setWishAmount('');
    setWishNote('');
  }

  function markWishPurchased(item: WishItem) {
    setState((prev) => ({
      ...prev,
      wishlist: prev.wishlist.map((w) => (w.id === item.id ? { ...w, purchasedAt: todayIso() } : w)),
      transactions: [
        {
          id: uid('tx'),
          type: 'expense',
          title: item.name,
          amount: item.amount,
          category: 'Shopping',
          date: todayIso(),
          note: 'Purchased from Wishlist',
        },
        ...prev.transactions,
      ],
    }));
  }

  function deleteWish(id: string) {
    setState((prev) => ({ ...prev, wishlist: prev.wishlist.filter((w) => w.id !== id) }));
  }

  function addEmi(e: FormEvent) {
    e.preventDefault();
    const amount = Number(emiAmount);
    const dueDay = Math.max(1, Math.min(31, parseInt(emiDay, 10) || 5));
    if (!emiName.trim() || !Number.isFinite(amount) || amount <= 0) return;
    const item: EmiItem = { id: uid('emi'), name: emiName.trim(), amount, dueDay, payments: {} };
    setState((prev) => ({ ...prev, emis: [...prev.emis, item].sort((a, b) => a.dueDay - b.dueDay) }));
    setEmiName('');
    setEmiAmount('');
  }

  function openPayEmi(item: EmiItem) {
    setPayingEmi(item);
    setPaidByChoice('Self');
    setPaidByCustom('');
    setDeductFromMe(true);
  }

  function confirmPayEmi(e: FormEvent) {
    e.preventDefault();
    if (!payingEmi) return;
    const paidBy = paidByChoice === 'Other' ? (paidByCustom.trim() || 'Family') : paidByChoice;
    const txId = deductFromMe ? uid('tx') : undefined;
    setState((prev) => ({
      ...prev,
      emis: prev.emis.map((em) =>
        em.id === payingEmi.id
          ? {
              ...em,
              payments: {
                ...em.payments,
                [summary.monthKey]: {
                  paidBy,
                  deductedFromMe: deductFromMe,
                  paidAt: todayIso(),
                  txId,
                },
              },
            }
          : em,
      ),
      transactions: deductFromMe && txId
        ? [
            {
              id: txId,
              type: 'expense',
              title: `${payingEmi.name} (EMI)`,
              amount: payingEmi.amount,
              category: 'EMI',
              date: todayIso(),
              note: `Paid by ${paidBy}`,
            },
            ...prev.transactions,
          ]
        : prev.transactions,
    }));
    setPayingEmi(null);
  }

  function undoEmiPayment(item: EmiItem) {
    const rec = item.payments[summary.monthKey];
    if (!rec) return;
    setState((prev) => ({
      ...prev,
      emis: prev.emis.map((em) => {
        if (em.id !== item.id) return em;
        const nextPayments = { ...em.payments };
        delete nextPayments[summary.monthKey];
        return { ...em, payments: nextPayments };
      }),
      transactions: rec.txId ? prev.transactions.filter((t) => t.id !== rec.txId) : prev.transactions,
    }));
  }

  function deleteEmi(id: string) {
    setState((prev) => ({ ...prev, emis: prev.emis.filter((em) => em.id !== id) }));
  }

  function applyPhoneRecharge(planLabel: string, amount: number, validityDays: number) {
    if (!Number.isFinite(amount) || amount <= 0) return;
    const date = todayIso();
    const nextDueDate = addDaysIso(date, validityDays);
    const txId = uid('tx');
    const rec: RechargeRecord = {
      id: uid('rech'),
      planLabel,
      amount,
      validityDays,
      date,
      nextDueDate,
      txId,
    };
    setState((prev) => ({
      ...prev,
      recharges: [rec, ...prev.recharges],
      transactions: [
        {
          id: txId,
          type: 'expense',
          title: `Phone Recharge (${planLabel})`,
          amount,
          category: 'Recharge',
          date,
          note: `Valid ${validityDays}d · Next due ${nextDueDate}`,
        },
        ...prev.transactions,
      ],
    }));
  }

  function deleteRecharge(rec: RechargeRecord) {
    setState((prev) => ({
      ...prev,
      recharges: prev.recharges.filter((r) => r.id !== rec.id),
      transactions: rec.txId ? prev.transactions.filter((t) => t.id !== rec.txId) : prev.transactions,
    }));
  }

  function downloadReportCsv() {
    const csv = rangeReportToCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledger-report-${report.from}-to-${report.to}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const pendingWishes = state.wishlist.filter((w) => !w.purchasedAt);
  const boughtWishes = state.wishlist.filter((w) => Boolean(w.purchasedAt));
  const pendingEmisCount = state.emis.filter((e) => !e.payments[summary.monthKey]).length;
  const visibleTxs = state.transactions.filter((t) => txFilter === 'all' || t.type === txFilter);

  function selectTab(next: Tab) {
    setTab(next);
    setMenuOpen(false);
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  }

  function goHome() {
    selectTab('dashboard');
  }

  return (
    <div className="app-layout">
      {/* Mobile Top Bar */}
      <header className="mobile-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="icon-btn"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={20} />
          </button>
          <button type="button" className="mobile-brand-btn" onClick={goHome} aria-label="Ledger Home">
            <img src="/favicon.svg" alt="Ledger" width={26} height={26} />
            <strong style={{ fontSize: 16 }}>Ledger</strong>
          </button>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="btn sm primary" onClick={() => openTxModal('expense')}>
            <Plus size={14} /> Expense
          </button>
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </header>

      {menuOpen && <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} />}

      {/* Evolve-Inspired Calm Left Sidebar (also slides out on mobile) */}
      <aside className={`sidebar${menuOpen ? ' open' : ''}`}>
        <div className="sidebar-head">
          <button type="button" className="brand-badge" onClick={goHome} aria-label="Ledger Home">
            <img src="/favicon.svg" alt="Ledger" width={36} height={36} />
            <div>
              <div className="brand-name">ledger</div>
              <div className="brand-sub">money clarity</div>
            </div>
          </button>
          <button
            type="button"
            className="icon-btn drawer-close"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          >
            <X size={19} />
          </button>
        </div>

        <nav className="nav-group" aria-label="Primary navigation">
          <div className="nav-label">Your Money</div>
          <button type="button" className={`nav-item${tab === 'dashboard' ? ' active' : ''}`} onClick={() => selectTab('dashboard')}>
            <LayoutDashboard size={17} /> Dashboard
          </button>
          <button type="button" className={`nav-item${tab === 'transactions' ? ' active' : ''}`} onClick={() => selectTab('transactions')}>
            <ReceiptText size={17} /> Activity
            <span className="nav-count">{state.transactions.length}</span>
          </button>
          <button type="button" className={`nav-item${tab === 'wishlist' ? ' active' : ''}`} onClick={() => selectTab('wishlist')}>
            <ShoppingBag size={17} /> Purchases &amp; Wish
            <span className="nav-count">{pendingWishes.length}</span>
          </button>
          <button type="button" className={`nav-item${tab === 'emis' ? ' active' : ''}`} onClick={() => selectTab('emis')}>
            <CalendarClock size={17} /> EMIs &amp; Recharge
            <span className="nav-count">{pendingEmisCount}</span>
          </button>
          <button type="button" className={`nav-item${tab === 'reports' ? ' active' : ''}`} onClick={() => selectTab('reports')}>
            <BarChart3 size={17} /> Reports &amp; Guide
          </button>
          <button type="button" className={`nav-item${tab === 'settings' ? ' active' : ''}`} onClick={() => selectTab('settings')}>
            <Settings size={17} /> Settings
          </button>
        </nav>

        <div className="salary-card">
          <div className="salary-card-title">Next Salary ({state.settings.salaryDay}th)</div>
          <div className="salary-card-days">{summary.daysToSalary} days left</div>
          <div className="salary-card-sub">
            Daily avg: {formatInr(summary.avgDailySpend)}/day
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '0 4px' }}>
            <span
              className={`pill ${
                syncStatus === 'synced'
                  ? 'good'
                  : syncStatus === 'syncing'
                    ? 'blue'
                    : syncStatus === 'error' || syncStatus === 'setup-required'
                      ? 'warn'
                      : 'neutral'
              }`}
              title={syncError || (lastSyncedAt ? `Last synced ${lastSyncedAt}` : 'Local browser storage')}
            >
              {syncStatus === 'synced' ? (
                <>
                  <Cloud size={12} /> Synced{lastSyncedAt ? ` · ${lastSyncedAt}` : ''}
                </>
              ) : syncStatus === 'syncing' ? (
                <>
                  <RefreshCw size={12} /> Syncing…
                </>
              ) : syncStatus === 'setup-required' ? (
                <>
                  <CloudOff size={12} /> DB Setup Needed
                </>
              ) : syncStatus === 'error' ? (
                <>
                  <CloudOff size={12} /> Sync Retry
                </>
              ) : (
                <>
                  <CloudOff size={12} /> Local Only
                </>
              )}
            </span>
            {dotSession && (
              <button
                type="button"
                className="icon-btn"
                onClick={() => runCloudSync(dotSession)}
                title="Sync now"
                aria-label="Sync now"
              >
                <RefreshCw size={14} />
              </button>
            )}
          </div>
          <div className="sidebar-footer">
            {dotSession ? (
              <button type="button" className="btn sm" onClick={() => dotClient.signOut()} title={`Signed in as ${dotSession.user.email}`}>
                {dotSession.user.name} · Out
              </button>
            ) : (
              <button type="button" className="btn sm primary" onClick={() => dotClient.signIn({ returnTo: window.location.href })}>
                <Cloud size={13} /> Sync (Dot ID)
              </button>
            )}
            <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-area">
        {tab === 'dashboard' && (
          <>
            <section className="hero-wallet">
              <div className="hero-top">
                <div>
                  <div className="hero-kicker">Safe to Spend Right Now</div>
                  <div className="hero-amount">{formatInr(summary.safeToSpend)}</div>
                  <div className="hero-sub">
                    After reserving {formatInr(summary.upcomingUnpaidEmis)} for upcoming EMIs & {formatInr(summary.expectedDailyReserve)} for the next {summary.daysToSalary} days
                    {summary.activeBuffer > 0 ? ` + ${formatInr(summary.activeBuffer)} buffer` : ''}.
                  </div>
                </div>
                <div className="hero-actions">
                  <button type="button" className="hero-btn white" onClick={() => openTxModal('expense')}>
                    <Plus size={16} /> Add Expense
                  </button>
                  <button type="button" className="hero-btn glass" onClick={() => setDirectBuyOpen(true)}>
                    <ShoppingBag size={16} /> Bought Item
                  </button>
                  <button type="button" className="hero-btn glass" onClick={() => openTxModal('income')}>
                    <ArrowDownLeft size={16} /> Income
                  </button>
                </div>
              </div>

              <div className="hero-strip">
                <div className="strip-item">
                  <span>Current Balance</span>
                  <strong>{formatInr(summary.currentBalance)}</strong>
                </div>
                <div className="strip-item">
                  <span>Spent This Month</span>
                  <strong>{formatInr(summary.monthExpense)}</strong>
                </div>
                <div className="strip-item">
                  <span>Upcoming EMIs</span>
                  <strong>{formatInr(summary.upcomingUnpaidEmis)}</strong>
                </div>
                <div className="strip-item">
                  <span>Paid by Family (EMIs)</span>
                  <strong>{formatInr(summary.monthEmiPaidByFamily)}</strong>
                </div>
              </div>
            </section>

            {/* Quick 1-Tap Phone Recharge Strip */}
            <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Smartphone size={20} color="var(--accent)" />
                <div>
                  <strong style={{ fontSize: 14.5 }}>1-Tap Phone Recharge</strong>
                  <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                    {latestRecharge && rechargeDaysLeft !== null
                      ? `Last: ${latestRecharge.planLabel} (${formatInr(latestRecharge.amount)}) · Next due ${latestRecharge.nextDueDate} (${rechargeDaysLeft >= 0 ? `${rechargeDaysLeft}d left` : 'Due now!'})`
                      : 'Click a plan to deduct recharge & track next due date automatically.'}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {state.settings.rechargeMonthlyPrice <= 0 && state.settings.recharge3MonthPrice <= 0 ? (
                  <button type="button" className="btn sm primary" onClick={() => selectTab('settings')}>
                    Set Recharge Plans
                  </button>
                ) : (
                  <>
                    {state.settings.rechargeMonthlyPrice > 0 && (
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => applyPhoneRecharge('1-Month Plan', state.settings.rechargeMonthlyPrice, state.settings.rechargeMonthlyDays)}
                      >
                        1-Month ({formatInr(state.settings.rechargeMonthlyPrice)})
                      </button>
                    )}
                    {state.settings.recharge3MonthPrice > 0 && (
                      <button
                        type="button"
                        className="btn sm primary"
                        onClick={() => applyPhoneRecharge('3-Month Plan', state.settings.recharge3MonthPrice, state.settings.recharge3MonthDays)}
                      >
                        3-Month ({formatInr(state.settings.recharge3MonthPrice)})
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            {state.settings.openingBalance === 0 && state.transactions.length === 0 && (
              <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <strong style={{ fontSize: 15 }}>Welcome to Ledger! Start by setting your current bank balance & salary.</strong>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 3 }}>
                    Once set, Ledger guards your EMIs, tracks phone recharges, and guides your future purchases.
                  </div>
                </div>
                <button type="button" className="btn primary" onClick={() => setTab('settings')}>
                  Setup Balance & Salary
                </button>
              </div>
            )}

            <div className="grid-2">
              <div className="card">
                <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Monthly Spend Breakdown</h3>
                <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--muted)' }}>
                  Daily: <strong>{formatInr(summary.monthDailySpend)}</strong> · Personal: <strong>{formatInr(summary.monthPersonalSpend)}</strong>
                </p>
                {summary.byCategory.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>No expenses logged yet this month.</p>
                ) : (
                  summary.byCategory.map((c) => (
                    <div key={c.category} className="cat-bar-row">
                      <div className="cat-bar-head">
                        <span><strong>{c.category}</strong></span>
                        <span>{formatInr(c.amount)} ({c.pct.toFixed(0)}%)</span>
                      </div>
                      <div className="cat-track">
                        <div className="cat-fill" style={{ width: `${Math.max(4, c.pct)}%` }} />
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <h3 style={{ margin: 0, fontSize: 16 }}>Recent Activity</h3>
                  {state.transactions.length > 5 && (
                    <button type="button" className="btn sm" onClick={() => setTab('transactions')}>View all</button>
                  )}
                </div>
                {state.transactions.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
                    Tap <strong>+ Add Expense</strong> or <strong>Bought Item</strong> to log your first entry.
                  </p>
                ) : (
                  <div className="list">
                    {state.transactions.slice(0, 6).map((tx) => (
                      <div key={tx.id} className="list-row">
                        <div>
                          <strong style={{ fontSize: 13.5 }}>{tx.title}</strong>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {tx.category} · {tx.date}
                          </div>
                        </div>
                        <strong style={{ color: tx.type === 'income' ? 'var(--accent)' : 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>
                          {tx.type === 'income' ? '+' : '-'}{formatInr(tx.amount)}
                        </strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {tab === 'transactions' && (
          <>
            <div className="page-head">
              <div>
                <h1>Activity & Ledger</h1>
                <p>All your daily expenses, direct purchases, recharges, salary credits, and freelance income.</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={() => openTxModal('income')}>+ Income</button>
                <button type="button" className="btn primary" onClick={() => openTxModal('expense')}>+ Expense</button>
              </div>
            </div>

            <div className="chip-row">
              {(['all', 'expense', 'income'] as const).map((f) => (
                <button key={f} type="button" className={`chip${txFilter === f ? ' active' : ''}`} onClick={() => setTxFilter(f)}>
                  {f === 'all' ? 'All' : f === 'expense' ? 'Expenses' : 'Income'}
                </button>
              ))}
            </div>

            <div className="card">
              {visibleTxs.length === 0 ? (
                <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14 }}>No transactions found.</p>
              ) : (
                <div className="list">
                  {visibleTxs.map((tx) => (
                    <div key={tx.id} className="list-row">
                      <div>
                        <strong style={{ fontSize: 14 }}>{tx.title}</strong>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {tx.category} · {tx.date}{tx.note ? ` · ${tx.note}` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <strong style={{ color: tx.type === 'income' ? 'var(--accent)' : 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>
                          {tx.type === 'income' ? '+' : '-'}{formatInr(tx.amount)}
                        </strong>
                        <button type="button" className="icon-btn" onClick={() => deleteTx(tx.id)} aria-label="Delete">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'wishlist' && (
          <>
            <div className="page-head">
              <div>
                <h1>Purchases & Wishlist</h1>
                <p>Safe-to-Spend right now: <strong>{formatInr(summary.safeToSpend)}</strong></p>
              </div>
              <button type="button" className="btn primary" onClick={() => setDirectBuyOpen(true)}>
                <ShoppingBag size={15} /> + Bought Item (Not in List)
              </button>
            </div>

            <form className="card form-grid" onSubmit={addWish}>
              <label className="field">
                Future Item Name
                <input className="input" required placeholder="e.g. Monitor, Shoes, Phone" value={wishName} onChange={(e) => setWishName(e.target.value)} />
              </label>
              <label className="field">
                Amount (₹)
                <input className="input" type="number" required min={1} placeholder="3500" value={wishAmount} onChange={(e) => setWishAmount(e.target.value)} />
              </label>
              <label className="field">
                Priority
                <select className="select" value={wishPriority} onChange={(e) => setWishPriority(e.target.value as WishPriority)}>
                  <option value="Must">Must Buy</option>
                  <option value="Want">Want</option>
                  <option value="Someday">Someday</option>
                </select>
              </label>
              <label className="field">
                Note (Optional)
                <input className="input" placeholder="e.g. Amazon sale" value={wishNote} onChange={(e) => setWishNote(e.target.value)} />
              </label>
              <button type="submit" className="btn primary">
                <Plus size={15} /> Add to Wishlist
              </button>
            </form>

            {pendingWishes.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>
                Add items you plan to purchase — or tap <strong>+ Bought Item (Not in List)</strong> above to log any direct purchase!
              </div>
            ) : (
              <div className="list">
                {pendingWishes.map((item) => {
                  const verdict = evaluateWish(item, summary, state.settings);
                  const pillClass = verdict.status === 'buy' ? 'good' : verdict.status === 'wait' ? 'warn' : 'bad';
                  const readiness = Math.max(0, Math.min(100, Math.round((Math.max(0, summary.safeToSpend) / item.amount) * 100)));
                  return (
                    <div key={item.id} className="wish-card">
                      <div className="wish-top">
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 16.5 }}>{item.name}</strong>
                            <span className="pill neutral">{item.priority}</span>
                            <span className={`pill ${pillClass}`}>{verdict.badge}</span>
                          </div>
                          {item.note && <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 3 }}>{item.note}</div>}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 19, fontVariantNumeric: 'tabular-nums' }}>{formatInr(item.amount)}</strong>
                          <button type="button" className="btn sm primary" onClick={() => markWishPurchased(item)}>
                            <CheckCircle2 size={14} /> Bought
                          </button>
                          <button type="button" className="icon-btn" onClick={() => deleteWish(item.id)} aria-label="Delete wish">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                      <div className="cat-track">
                        <div className="cat-fill" style={{ width: `${readiness}%` }} />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, color: 'var(--muted)' }}>
                        <span>{verdict.reason}</span>
                        <strong style={{ flexShrink: 0 }}>{readiness}% ready</strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {boughtWishes.length > 0 && (
              <div className="card">
                <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Purchased Items History</h3>
                <div className="list">
                  {boughtWishes.map((w) => (
                    <div key={w.id} className="list-row">
                      <span>
                        <strong>{w.name}</strong>{' '}
                        {w.unplanned && <span className="pill blue" style={{ marginLeft: 4 }}>Direct</span>}
                        <span style={{ color: 'var(--muted)', fontSize: 12, marginLeft: 6 }}>Bought {w.purchasedAt}</span>
                      </span>
                      <strong>{formatInr(w.amount)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'emis' && (
          <>
            <div className="page-head">
              <div>
                <h1>EMIs & Phone Recharge</h1>
                <p>Guard recurring EMIs (with Bhai/Pitaji Paid-By tracking) & 1-tap Monthly / 3-Month Phone Recharges.</p>
              </div>
            </div>

            {/* Phone Recharge Section */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Smartphone size={19} color="var(--accent)" />
                  <h3 style={{ margin: 0, fontSize: 16 }}>Phone Recharge (1-Tap Plans)</h3>
                </div>
                {latestRecharge && rechargeDaysLeft !== null && (
                  <span className={`pill ${rechargeDaysLeft <= 3 ? 'bad' : rechargeDaysLeft <= 10 ? 'warn' : 'good'}`}>
                    Next due: {latestRecharge.nextDueDate} ({rechargeDaysLeft >= 0 ? `${rechargeDaysLeft}d left` : 'Overdue'})
                  </span>
                )}
              </div>

              <div className="grid-2">
                <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>1-Month Plan ({state.settings.rechargeMonthlyDays} days)</strong>
                    <strong style={{ fontSize: 18 }}>{formatInr(state.settings.rechargeMonthlyPrice)}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => applyPhoneRecharge('1-Month Plan', state.settings.rechargeMonthlyPrice, state.settings.rechargeMonthlyDays)}
                  >
                    Tap to Recharge {formatInr(state.settings.rechargeMonthlyPrice)}
                  </button>
                </div>

                <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>3-Month Plan ({state.settings.recharge3MonthDays} days)</strong>
                    <strong style={{ fontSize: 18 }}>{formatInr(state.settings.recharge3MonthPrice)}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => applyPhoneRecharge('3-Month Plan', state.settings.recharge3MonthPrice, state.settings.recharge3MonthDays)}
                  >
                    Tap to Recharge {formatInr(state.settings.recharge3MonthPrice)}
                  </button>
                </div>
              </div>

              <form
                className="form-grid"
                onSubmit={(e) => {
                  e.preventDefault();
                  const amt = Number(customRechAmt);
                  const d = Math.max(1, parseInt(customRechDays, 10) || 28);
                  if (amt > 0) {
                    applyPhoneRecharge(`Custom (${d}d)`, amt, d);
                    setCustomRechAmt('');
                  }
                }}
              >
                <label className="field">
                  Manual Custom Recharge (₹)
                  <input className="input" type="number" min={1} placeholder="e.g. 349" value={customRechAmt} onChange={(e) => setCustomRechAmt(e.target.value)} />
                </label>
                <label className="field">
                  Validity (Days)
                  <input className="input" type="number" min={1} max={365} value={customRechDays} onChange={(e) => setCustomRechDays(e.target.value)} />
                </label>
                <button type="submit" className="btn">Log Custom Recharge</button>
              </form>

              {state.recharges.length > 0 && (
                <div className="list">
                  {state.recharges.slice(0, 5).map((r) => (
                    <div key={r.id} className="list-row">
                      <span>
                        <strong>{r.planLabel}</strong> · {r.date} → valid till <strong>{r.nextDueDate}</strong>
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong>{formatInr(r.amount)}</strong>
                        <button type="button" className="icon-btn" onClick={() => deleteRecharge(r)} aria-label="Delete recharge">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* EMIs Section */}
            <form className="card form-grid" onSubmit={addEmi}>
              <label className="field">
                EMI / Bill Name
                <input className="input" required placeholder="e.g. Bike EMI, Phone EMI, WiFi" value={emiName} onChange={(e) => setEmiName(e.target.value)} />
              </label>
              <label className="field">
                Amount (₹)
                <input className="input" type="number" required min={1} placeholder="4500" value={emiAmount} onChange={(e) => setEmiAmount(e.target.value)} />
              </label>
              <label className="field">
                Due Date (Day of Month)
                <input className="input" type="number" required min={1} max={31} value={emiDay} onChange={(e) => setEmiDay(e.target.value)} />
              </label>
              <button type="submit" className="btn primary">
                <Plus size={15} /> Add EMI / Bill
              </button>
            </form>

            {state.emis.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 32 }}>
                Add your recurring EMIs, Rent, SIPs, or Bills with their due dates so Ledger protects them every month.
              </div>
            ) : (
              <div className="list">
                {state.emis.map((emi) => {
                  const rec = emi.payments[summary.monthKey];
                  return (
                    <div key={emi.id} className="wish-card">
                      <div className="wish-top">
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 16 }}>{emi.name}</strong>
                            <span className="pill neutral">Every {emi.dueDay}th</span>
                            {rec ? (
                              <span className={`pill ${rec.deductedFromMe ? 'good' : 'blue'}`}>
                                ✓ Paid by {rec.paidBy} ({rec.paidAt})
                              </span>
                            ) : (
                              <span className="pill warn">Pending this month</span>
                            )}
                          </div>
                          {rec && !rec.deductedFromMe && (
                            <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                              Not deducted from your balance (released back to Safe-to-Spend).
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 18 }}>{formatInr(emi.amount)}</strong>
                          {rec ? (
                            <button type="button" className="btn sm" onClick={() => undoEmiPayment(emi)}>
                              <Undo2 size={14} /> Undo
                            </button>
                          ) : (
                            <button type="button" className="btn sm primary" onClick={() => openPayEmi(emi)}>
                              <CheckCircle2 size={14} /> Mark Paid
                            </button>
                          )}
                          <button type="button" className="icon-btn" onClick={() => deleteEmi(emi.id)} aria-label="Delete EMI">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'reports' && (
          <>
            <div className="page-head">
              <div>
                <h1>Reports & Money Guidance</h1>
                <p>Analyze your personal spend, EMIs paid by you vs Bhai/Pitaji, and recharges across any date range.</p>
              </div>
              <button type="button" className="btn primary" onClick={downloadReportCsv}>
                <Download size={15} /> Export CSV Report
              </button>
            </div>

            <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div className="chip-row">
                {([
                  ['weekly', 'Weekly (7 Days)'],
                  ['monthly', 'This Month'],
                  ['last-month', 'Last Month'],
                  ['custom', 'Custom Range'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={`chip${reportPreset === id ? ' active' : ''}`}
                    onClick={() => selectReportPreset(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="date"
                  className="input"
                  style={{ width: 150 }}
                  value={rangeFrom}
                  onChange={(e) => { setReportPreset('custom'); setRangeFrom(e.target.value); }}
                />
                <span style={{ color: 'var(--muted)', fontSize: 13 }}>to</span>
                <input
                  type="date"
                  className="input"
                  style={{ width: 150 }}
                  value={rangeTo}
                  onChange={(e) => { setReportPreset('custom'); setRangeTo(e.target.value); }}
                />
              </div>
            </div>

            {/* Smart Guidance Card */}
            <div className="card" style={{ borderColor: 'color-mix(in srgb, var(--accent) 40%, var(--line))' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <Sparkles size={18} color="var(--accent)" />
                <h3 style={{ margin: 0, fontSize: 15.5 }}>Smart Guidance ({report.from} → {report.to})</h3>
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13.5 }}>
                {report.guidance.map((g, i) => <li key={i}>{g}</li>)}
              </ul>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>Spend Summary ({report.days} days)</h3>
                <div className="list">
                  <div className="list-row"><span>Total Income</span><strong style={{ color: 'var(--accent)' }}>{formatInr(report.income)}</strong></div>
                  <div className="list-row"><span>Total Spent (By Me)</span><strong>{formatInr(report.expense)}</strong></div>
                  <div className="list-row"><span>Daily Expenses (Daily / Food / Petrol)</span><strong>{formatInr(report.dailySpend)}</strong></div>
                  <div className="list-row"><span>Personal & Shopping</span><strong>{formatInr(report.personalSpend)}</strong></div>
                  <div className="list-row"><span>Phone Recharges</span><strong>{formatInr(report.rechargeSpend)}</strong></div>
                  <div className="list-row"><span>EMIs Paid by Me</span><strong>{formatInr(report.emiPaidByMe)}</strong></div>
                </div>
              </div>

              <div className="card">
                <h3 style={{ margin: '0 0 12px', fontSize: 15.5 }}>EMIs Paid by Family (Bhai / Pitaji)</h3>
                {report.emiPaidByOthers.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
                    Is date range mein koi EMI family member ke naam se mark nahi hui hai.
                  </p>
                ) : (
                  <div className="list">
                    {report.emiPaidByOthers.map((f) => (
                      <div key={f.name} className="list-row">
                        <span><strong>{f.name}</strong> ({f.count} EMI{f.count > 1 ? 's' : ''})</span>
                        <strong style={{ color: 'var(--blue)' }}>{formatInr(f.amount)}</strong>
                      </div>
                    ))}
                    <div className="list-row" style={{ background: 'var(--blue-bg)' }}>
                      <strong>Total Covered by Family</strong>
                      <strong style={{ color: 'var(--blue)' }}>{formatInr(report.totalEmiByFamily)}</strong>
                    </div>
                  </div>
                )}

                {report.byCategory.length > 0 && (
                  <div style={{ marginTop: 18 }}>
                    <h4 style={{ margin: '0 0 8px', fontSize: 14 }}>Category Share</h4>
                    {report.byCategory.map((c) => (
                      <div key={c.category} className="cat-bar-row">
                        <div className="cat-bar-head">
                          <span><strong>{c.category}</strong></span>
                          <span>{formatInr(c.amount)} ({c.pct.toFixed(0)}%)</span>
                        </div>
                        <div className="cat-track">
                          <div className="cat-fill" style={{ width: `${Math.max(4, c.pct)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {tab === 'settings' && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20 }}>Balance, Salary, Recharge Plans & Safety</h2>
              <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
                Set your 7th salary cycle, 1-tap phone recharge plan prices, and optional emergency buffer.
              </p>
            </div>
            <div className="form-grid">
              <label className="field">
                Opening / Current Bank Balance (₹)
                <input
                  className="input"
                  type="number"
                  value={state.settings.openingBalance}
                  onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, openingBalance: Number(e.target.value) || 0 } }))}
                />
              </label>
              <label className="field">
                Monthly Salary (₹)
                <input
                  className="input"
                  type="number"
                  value={state.settings.monthlySalary}
                  onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, monthlySalary: Number(e.target.value) || 0 } }))}
                />
              </label>
              <label className="field">
                Salary Date (Day of Month)
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={28}
                  value={state.settings.salaryDay}
                  onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, salaryDay: Math.max(1, Math.min(28, Number(e.target.value) || 7)) } }))}
                />
              </label>
              <label className="field">
                Estimated Daily Expense (₹/day)
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={state.settings.dailyBudget}
                  onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, dailyBudget: Math.max(0, Number(e.target.value) || 0) } }))}
                />
              </label>
            </div>

            <div style={{ paddingTop: 14, borderTop: '1px solid var(--line)' }}>
              <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>Phone Recharge Preset Prices</h3>
              <div className="form-grid">
                <label className="field">
                  1-Month Plan Price (₹)
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={state.settings.rechargeMonthlyPrice}
                    onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, rechargeMonthlyPrice: Number(e.target.value) || 0 } }))}
                  />
                </label>
                <label className="field">
                  1-Month Validity (Days)
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={state.settings.rechargeMonthlyDays}
                    onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, rechargeMonthlyDays: Number(e.target.value) || 28 } }))}
                  />
                </label>
                <label className="field">
                  3-Month Plan Price (₹)
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={state.settings.recharge3MonthPrice}
                    onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, recharge3MonthPrice: Number(e.target.value) || 0 } }))}
                  />
                </label>
                <label className="field">
                  3-Month Validity (Days)
                  <input
                    className="input"
                    type="number"
                    min={1}
                    value={state.settings.recharge3MonthDays}
                    onChange={(e) => setState((p) => ({ ...p, settings: { ...p.settings, recharge3MonthDays: Number(e.target.value) || 84 } }))}
                  />
                </label>
              </div>
            </div>

            <div style={{ paddingTop: 14, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={state.settings.emergencyBufferEnabled}
                  onChange={(e) =>
                    setState((p) => ({ ...p, settings: { ...p.settings, emergencyBufferEnabled: e.target.checked } }))
                  }
                />
                Enable Optional Emergency Buffer (lock minimum safety cash before saying “Buy Now”)
              </label>
              {state.settings.emergencyBufferEnabled && (
                <label className="field" style={{ maxWidth: 240 }}>
                  Emergency Buffer Amount (₹)
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={state.settings.emergencyBuffer}
                    onChange={(e) =>
                      setState((p) => ({ ...p, settings: { ...p.settings, emergencyBuffer: Math.max(0, Number(e.target.value) || 0) } }))
                    }
                  />
                </label>
              )}
            </div>

            <div style={{ paddingTop: 14, borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: 15 }}>Cloud Database & Cross-Device Sync</h3>
                  <p style={{ margin: '3px 0 0', fontSize: 13, color: 'var(--muted)' }}>
                    {dotSession
                      ? `Signed in as ${dotSession.user.email} — changes auto-sync to your private Supabase database.`
                      : 'Sign in with Dot ID to sync your expenses, EMIs, recharges & wishlist across phone and laptop.'}
                  </p>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {dotSession ? (
                    <>
                      <button type="button" className="btn sm primary" onClick={() => runCloudSync(dotSession)}>
                        <RefreshCw size={13} /> Sync Now
                      </button>
                      <button type="button" className="btn sm" onClick={() => dotClient.signOut()}>
                        Sign Out
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn sm primary"
                      onClick={() => dotClient.signIn({ returnTo: window.location.href })}
                    >
                      <Cloud size={13} /> Connect Dot ID for Cloud Sync
                    </button>
                  )}
                </div>
              </div>
              {syncError && (
                <div className="list-row" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', fontSize: 13 }}>
                  <span>{syncError}</span>
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button type="button" className="btn sm" onClick={exportJsonBackup}>
                  <Download size={13} /> Export JSON Backup
                </button>
                <label className="btn sm" style={{ cursor: 'pointer' }}>
                  <Upload size={13} /> Import JSON Backup
                  <input
                    type="file"
                    accept="application/json"
                    style={{ display: 'none' }}
                    onChange={(e) => importJsonBackup(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Quick Add Expense / Income Modal */}
      {txModal && (
        <div className="modal-backdrop" onClick={() => setTxModal(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submitTx}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              {txModal === 'expense' ? <ArrowUpRight size={18} color="var(--bad)" /> : <ArrowDownLeft size={18} color="var(--accent)" />}
              {txModal === 'expense' ? 'Add Expense' : 'Add Income (Salary / Freelance)'}
            </h3>
            <label className="field">
              Amount (₹)
              <input className="input" type="number" required autoFocus min={1} placeholder="250" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} />
            </label>
            <div className="field">
              Category
              <div className="chip-row">
                {(txModal === 'expense' ? EXPENSE_CATEGORIES : INCOME_SOURCES).map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`chip${txCategory === c ? ' active' : ''}`}
                    onClick={() => setTxCategory(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            <label className="field">
              Title / Note
              <input className="input" placeholder={txModal === 'expense' ? 'e.g. Chai & Snacks, Petrol' : 'e.g. Monthly Salary, Client work'} value={txTitle} onChange={(e) => setTxTitle(e.target.value)} />
            </label>
            <label className="field">
              Date
              <input className="input" type="date" value={txDate} onChange={(e) => setTxDate(e.target.value)} />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setTxModal(null)}>Cancel</button>
              <button type="submit" className="btn primary">Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Direct / Unplanned Purchase Modal */}
      {directBuyOpen && (
        <div className="modal-backdrop" onClick={() => setDirectBuyOpen(false)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={submitDirectPurchase}>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShoppingBag size={18} color="var(--accent)" /> Log Direct Purchase
            </h3>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)' }}>
              Jo item wishlist mein nahi tha, uska amount balance se deduct hoga aur Purchased History mein save hoga.
            </p>
            <label className="field">
              Item Name
              <input className="input" required autoFocus placeholder="e.g. Shirt, Earphones, Charger" value={directBuyName} onChange={(e) => setDirectBuyName(e.target.value)} />
            </label>
            <label className="field">
              Amount (₹)
              <input className="input" type="number" required min={1} placeholder="1200" value={directBuyAmount} onChange={(e) => setDirectBuyAmount(e.target.value)} />
            </label>
            <label className="field">
              Date
              <input className="input" type="date" value={directBuyDate} onChange={(e) => setDirectBuyDate(e.target.value)} />
            </label>
            <label className="field">
              Note (Optional)
              <input className="input" placeholder="e.g. Local market / Urgent" value={directBuyNote} onChange={(e) => setDirectBuyNote(e.target.value)} />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setDirectBuyOpen(false)}>Cancel</button>
              <button type="submit" className="btn primary">Deduct & Save</button>
            </div>
          </form>
        </div>
      )}

      {/* Manual EMI Complete Modal (Paid By: Self / Bhai / Pitaji / Custom) */}
      {payingEmi && (
        <div className="modal-backdrop" onClick={() => setPayingEmi(null)}>
          <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={confirmPayEmi}>
            <h3 style={{ margin: 0 }}>Mark EMI Completed</h3>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
              <strong>{payingEmi.name}</strong> — {formatInr(payingEmi.amount)} ({summary.monthKey})
            </p>
            <div className="field">
              Kisne pay kiya? (Paid by)
              <div className="chip-row">
                {(['Self', 'Bhai', 'Pitaji', 'Other'] as const).map((who) => (
                  <button
                    key={who}
                    type="button"
                    className={`chip${paidByChoice === who ? ' active' : ''}`}
                    onClick={() => {
                      setPaidByChoice(who);
                      setDeductFromMe(who === 'Self');
                    }}
                  >
                    {who}
                  </button>
                ))}
              </div>
            </div>
            {paidByChoice === 'Other' && (
              <label className="field">
                Name
                <input className="input" required placeholder="e.g. Mummy, Friend" value={paidByCustom} onChange={(e) => setPaidByCustom(e.target.value)} />
              </label>
            )}
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={deductFromMe}
                onChange={(e) => setDeductFromMe(e.target.checked)}
              />
              Deduct {formatInr(payingEmi.amount)} from my balance
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setPayingEmi(null)}>Cancel</button>
              <button type="submit" className="btn primary">Mark Completed</button>
            </div>
          </form>
        </div>
      )}

      <dot-ask-dobal app="ledger" title="Ask Dobal (Money Coach)" context={askContext} />
    </div>
  );
}
