'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  LayoutDashboard,
  Moon,
  Plus,
  ReceiptText,
  Settings,
  ShoppingBag,
  Sun,
  Trash2,
  Undo2,
} from 'lucide-react';
import { defineAskDobal } from '@dot-workspace/ask-dobal';
import { createDotIdClient, type DotSession } from '@dot-workspace/dot-id';
import {
  EXPENSE_CATEGORIES,
  INCOME_SOURCES,
  computeSummary,
  defaultLedgerState,
  evaluateWish,
  formatInr,
  loadLedgerState,
  saveLedgerState,
  todayIso,
  uid,
  type EmiItem,
  type ExpenseCategory,
  type IncomeSource,
  type LedgerState,
  type WishItem,
  type WishPriority,
} from '@/lib/ledger';

type Tab = 'dashboard' | 'transactions' | 'wishlist' | 'emis' | 'settings';

export default function LedgerHome() {
  const [state, setState] = useState<LedgerState>(defaultLedgerState);
  const [hydrated, setHydrated] = useState(false);
  const [tab, setTab] = useState<Tab>('dashboard');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [dotSession, setDotSession] = useState<DotSession | null>(null);
  const [txFilter, setTxFilter] = useState<'all' | 'expense' | 'income'>('all');

  // Quick Add Transaction Modal
  const [txModal, setTxModal] = useState<'expense' | 'income' | null>(null);
  const [txTitle, setTxTitle] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txCategory, setTxCategory] = useState<ExpenseCategory | IncomeSource>('Daily');
  const [txDate, setTxDate] = useState(todayIso());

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

  const dotClient = useMemo(() => createDotIdClient({ appId: 'ledger' }), []);

  useEffect(() => {
    setState(loadLedgerState());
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

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    window.localStorage.setItem('dot_ledger:theme', next);
  }

  const summary = useMemo(() => computeSummary(state), [state]);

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
    const cats = summary.byCategory.slice(0, 5).map((c) => `${c.category}: ${formatInr(c.amount)}`).join(', ');
    return [
      `Balance: ${formatInr(summary.currentBalance)} | Safe-to-Spend: ${formatInr(summary.safeToSpend)}`,
      `Salary: ${formatInr(state.settings.monthlySalary)} on ${state.settings.salaryDay}th (${summary.daysToSalary} days left)`,
      `This month spent: ${formatInr(summary.monthExpense)} (Daily: ${formatInr(summary.monthDailySpend)}, Personal: ${formatInr(summary.monthPersonalSpend)})`,
      `Upcoming EMIs: ${unpaidEmis || 'None'} | EMIs paid by family this month: ${formatInr(summary.monthEmiPaidByFamily)}`,
      `Top categories: ${cats || 'None'}`,
      `Wishlist: ${activeWishes || 'Empty'}`,
    ].join('\n');
  }, [state, summary]);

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

  const pendingWishes = state.wishlist.filter((w) => !w.purchasedAt);
  const boughtWishes = state.wishlist.filter((w) => Boolean(w.purchasedAt));
  const pendingEmisCount = state.emis.filter((e) => !e.payments[summary.monthKey]).length;
  const visibleTxs = state.transactions.filter((t) => txFilter === 'all' || t.type === txFilter);

  return (
    <div className="app-layout">
      {/* Mobile Top Bar */}
      <header className="mobile-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <img src="/favicon.svg" alt="Ledger" width={26} height={26} />
          <strong style={{ fontSize: 16 }}>Ledger</strong>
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

      {/* Evolve-Inspired Calm Left Sidebar */}
      <aside className="sidebar">
        <div className="brand-badge">
          <img src="/favicon.svg" alt="Ledger" width={36} height={36} />
          <div>
            <div className="brand-name">ledger</div>
            <div className="brand-sub">money clarity</div>
          </div>
        </div>

        <nav className="nav-group" aria-label="Primary navigation">
          <div className="nav-label">Your Money</div>
          <button type="button" className={`nav-item${tab === 'dashboard' ? ' active' : ''}`} onClick={() => setTab('dashboard')}>
            <LayoutDashboard size={17} /> Dashboard
          </button>
          <button type="button" className={`nav-item${tab === 'transactions' ? ' active' : ''}`} onClick={() => setTab('transactions')}>
            <ReceiptText size={17} /> Activity
            <span className="nav-count">{state.transactions.length}</span>
          </button>
          <button type="button" className={`nav-item${tab === 'wishlist' ? ' active' : ''}`} onClick={() => setTab('wishlist')}>
            <ShoppingBag size={17} /> Wishlist
            <span className="nav-count">{pendingWishes.length}</span>
          </button>
          <button type="button" className={`nav-item${tab === 'emis' ? ' active' : ''}`} onClick={() => setTab('emis')}>
            <CalendarClock size={17} /> EMIs & Bills
            <span className="nav-count">{pendingEmisCount}</span>
          </button>
          <button type="button" className={`nav-item${tab === 'settings' ? ' active' : ''}`} onClick={() => setTab('settings')}>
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

        <div className="sidebar-footer">
          {dotSession ? (
            <button type="button" className="btn sm" onClick={() => dotClient.signOut()} title={`Signed in as ${dotSession.user.email}`}>
              {dotSession.user.name} · Out
            </button>
          ) : (
            <button type="button" className="btn sm" onClick={() => dotClient.signIn({ returnTo: window.location.href })}>
              Sign in (Dot ID)
            </button>
          )}
          <button type="button" className="icon-btn" onClick={toggleTheme} aria-label="Toggle theme">
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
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
                  <button type="button" className="hero-btn glass" onClick={() => openTxModal('income')}>
                    <ArrowDownLeft size={16} /> Add Income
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

            {state.settings.openingBalance === 0 && state.transactions.length === 0 && (
              <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <strong style={{ fontSize: 15 }}>Welcome to Ledger! Start by setting your current bank balance & salary.</strong>
                  <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 3 }}>
                    Once set, Ledger automatically guards your EMIs and tells you what you can safely buy.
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
                  <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
                    No expenses logged yet this month.
                  </p>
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
                    Tap <strong>+ Add Expense</strong> or <strong>+ Add Income</strong> above to log your first entry.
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
                <p>All your daily expenses, personal spending, salary credits, and freelance income.</p>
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
                <h1>Future Purchases — Can I Afford It?</h1>
                <p>Safe-to-Spend right now: <strong>{formatInr(summary.safeToSpend)}</strong></p>
              </div>
            </div>

            <form className="card form-grid" onSubmit={addWish}>
              <label className="field">
                Item Name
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
                <Plus size={15} /> Add Item
              </button>
            </form>

            {pendingWishes.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 36 }}>
                Add items you plan to purchase — Ledger will check your balance, upcoming EMIs, and {state.settings.salaryDay}th salary to guide you!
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
                <h3 style={{ margin: '0 0 10px', fontSize: 14.5, color: 'var(--muted)' }}>Purchased History</h3>
                <div className="list">
                  {boughtWishes.map((w) => (
                    <div key={w.id} className="list-row">
                      <span><strong>{w.name}</strong> · <span style={{ color: 'var(--muted)', fontSize: 12 }}>Bought {w.purchasedAt}</span></span>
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
                <h1>EMIs & Fixed Monthly Bills</h1>
                <p>Upcoming EMIs are auto-reserved. If Bhai or Pitaji pays an EMI, mark it completed with their name so it won’t deduct from your balance!</p>
              </div>
            </div>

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
              <div className="card" style={{ textAlign: 'center', color: 'var(--muted)', padding: 36 }}>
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

        {tab === 'settings' && (
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20 }}>Balance, Salary Cycle & Safety Settings</h2>
              <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--muted)' }}>
                Customize your salary date, daily budget estimate, and optional emergency buffer.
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
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-tabs" aria-label="Mobile navigation">
        <button type="button" className={tab === 'dashboard' ? 'active' : ''} onClick={() => setTab('dashboard')}>
          <LayoutDashboard size={18} /> Home
        </button>
        <button type="button" className={tab === 'transactions' ? 'active' : ''} onClick={() => setTab('transactions')}>
          <ReceiptText size={18} /> Activity
        </button>
        <button type="button" className={tab === 'wishlist' ? 'active' : ''} onClick={() => setTab('wishlist')}>
          <ShoppingBag size={18} /> Wishlist
        </button>
        <button type="button" className={tab === 'emis' ? 'active' : ''} onClick={() => setTab('emis')}>
          <CalendarClock size={18} /> EMIs
        </button>
        <button type="button" className={tab === 'settings' ? 'active' : ''} onClick={() => setTab('settings')}>
          <Settings size={18} /> Settings
        </button>
      </nav>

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
