'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { User } from '@supabase/supabase-js'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown,
  CircleDollarSign, Copy, CreditCard, Edit2, Eye, EyeOff, LogOut, Plus, ReceiptText,
  Sparkles, Trash2, Wallet, X,
} from 'lucide-react'

type Expense = {
  id: string
  created_at: string
  expense_date: string
  title: string
  amount: number
  payment_mode: 'Cash' | 'Online'
  user_id: string
}

type ExpenseDraft = { expense_date: string; title: string; amount: string; payment_mode: 'Cash' | 'Online' }
const freshDraft = (): ExpenseDraft => ({ expense_date: new Date().toLocaleDateString('en-CA'), title: '', amount: '', payment_mode: 'Online' })
const sampleExpensesForMonth = (date: Date): Expense[] => {
  const key = monthKey(date)
  const createdAt = new Date(`${key}-20T12:00:00`).toISOString()
  return [
    { id: 'demo-groceries', created_at: createdAt, expense_date: `${key}-20`, title: 'Weekly groceries', amount: 1840, payment_mode: 'Online', user_id: 'demo' },
    { id: 'demo-transit', created_at: createdAt, expense_date: `${key}-14`, title: 'Metro card top-up', amount: 300, payment_mode: 'Cash', user_id: 'demo' },
    { id: 'demo-coffee', created_at: createdAt, expense_date: `${key}-08`, title: 'Coffee with friends', amount: 420, payment_mode: 'Online', user_id: 'demo' },
  ]
}
const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const parseMonth = (value: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return new Date()
  const [year, month] = value.split('-').map(Number)
  return new Date(year, month - 1, 1)
}
const rupees = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount)
const monthLabel = (date: Date) => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(date)
const dayLabel = (value: string) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`))

export function ExpenseTracker() {
  const [supabase, setSupabase] = useState<ReturnType<typeof createClient> | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'forgot'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [demoMode, setDemoMode] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [authMessageSuccess, setAuthMessageSuccess] = useState(false)
  const [month, setMonth] = useState(() => parseMonth(typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('month') ?? ''))
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<ExpenseDraft>(freshDraft)

  useEffect(() => {
    const client = createClient()
    setSupabase(client)
    let active = true
    client.auth.getSession().then(({ data }) => {
      if (active) { setUser(data.session?.user ?? null); setAuthReady(true) }
    })
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    const onPop = () => setMonth(parseMonth(new URLSearchParams(window.location.search).get('month') ?? ''))
    window.addEventListener('popstate', onPop)
    return () => { active = false; listener.subscription.unsubscribe(); window.removeEventListener('popstate', onPop) }
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    params.set('month', monthKey(month))
    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`)
  }, [month])

  const loadExpenses = useCallback(async () => {
    if (demoMode) { setExpenses(sampleExpensesForMonth(month)); setLoading(false); return }
    if (!supabase || !user) { setExpenses([]); setLoading(false); return }
    setLoading(true)
    const key = monthKey(month)
    const start = `${key}-01`
    const endDate = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    const end = `${key}-${String(endDate).padStart(2, '0')}`
    const { data, error } = await supabase.from('expenses').select('id,created_at,expense_date,title,amount,payment_mode,user_id').eq('user_id', user.id).gte('expense_date', start).lte('expense_date', end).order('expense_date', { ascending: false }).order('created_at', { ascending: false })
    if (error) setFormError('We couldn’t load your expenses. Please try again.')
    else { setExpenses((data ?? []) as Expense[]); setFormError('') }
    setLoading(false)
  }, [demoMode, month, supabase, user])

  useEffect(() => { void loadExpenses() }, [loadExpenses])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const totals = useMemo(() => expenses.reduce((sum, expense) => {
    if (expense.payment_mode === 'Cash') sum.cash += Number(expense.amount)
    else sum.online += Number(expense.amount)
    return sum
  }, { cash: 0, online: 0 }), [expenses])
  const grandTotal = totals.cash + totals.online

  const authenticate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setAuthBusy(true)
    setAuthMessage('')
    setAuthMessageSuccess(false)

    if (authMode === 'forgot') {
      const redirectTo = new URL(process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback`)
      redirectTo.searchParams.set('next', '/reset-password')
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo.toString() })
      setAuthMessage(error ? 'We couldn’t process that request right now. Please try again.' : 'If an account exists for this email, you’ll receive a password reset link.')
      setAuthMessageSuccess(!error)
      setAuthBusy(false)
      return
    }

    const result = authMode === 'signup'
      ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback` } })
      : await supabase.auth.signInWithPassword({ email, password })
    if (result.error) setAuthMessage(result.error.message.toLowerCase().includes('invalid login') ? 'Email or password is incorrect.' : result.error.message)
    else if (authMode === 'signup' && !result.data.session) setAuthMessage('Check your inbox to confirm your email, then sign in.')
    setAuthBusy(false)
  }

  const signInWithGoogle = async () => {
    if (!supabase) return
    setAuthBusy(true)
    setAuthMessage('')
    setAuthMessageSuccess(false)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback` },
    })
    if (error) {
      setAuthMessage('Google sign-in could not start. Please try email and password instead.')
      setAuthBusy(false)
    }
  }

  const saveExpense = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !user || demoMode) return
    setFormError('')
    const amount = Number(draft.amount)
    if (!draft.title.trim() || !draft.expense_date || !Number.isFinite(amount) || amount <= 0) { setFormError('Enter a title and a valid amount greater than zero.'); return }
    if (draft.expense_date.slice(0, 7) !== monthKey(month)) { setFormError('Choose a date within the selected month.'); return }
    setSaving(true)
    const payload = { expense_date: draft.expense_date, title: draft.title.trim().slice(0, 120), amount, payment_mode: draft.payment_mode, user_id: user?.id }
    const result = editingId
      ? await supabase.from('expenses').update(payload).eq('id', editingId).eq('user_id', user!.id)
      : await supabase.from('expenses').insert(payload)
    if (result.error) setFormError('Your expense could not be saved. Please try again.')
    else { setDraft(freshDraft()); setEditingId(null); setNotice(editingId ? 'Expense updated' : 'Expense added'); await loadExpenses() }
    setSaving(false)
  }

  const editExpense = (expense: Expense) => {
    if (demoMode) return
    setEditingId(expense.id)
    setDraft({ expense_date: expense.expense_date, title: expense.title, amount: String(expense.amount), payment_mode: expense.payment_mode })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const deleteExpense = async (expense: Expense) => {
    if (!supabase || !user || demoMode) return
    if (!window.confirm(`Delete “${expense.title}” (${rupees(Number(expense.amount))})? This can’t be undone.`)) return
    const { error } = await supabase.from('expenses').delete().eq('id', expense.id).eq('user_id', user!.id)
    if (error) setFormError('This expense could not be deleted. Please try again.')
    else { setNotice('Expense deleted'); await loadExpenses() }
  }

  const changeMonth = (offset: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1))
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setNotice('Share link copied') }
    catch { setNotice('Unable to copy link. Copy the address bar URL instead.') }
  }

  const downloadBill = () => {
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    doc.setFillColor(25, 55, 45); doc.rect(0, 0, 210, 48, 'F')
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.text('MONTHLY EXPENSE REPORT', 15, 21)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(monthLabel(month), 15, 32); doc.text(`${expenses.length} ${expenses.length === 1 ? 'transaction' : 'transactions'}`, 15, 40)
    autoTable(doc, { startY: 58, head: [['Date', 'Description', 'Mode', 'Amount']], body: expenses.map(e => [dayLabel(e.expense_date), e.title, e.payment_mode, rupees(Number(e.amount))]), styles: { fontSize: 9, cellPadding: 3 }, headStyles: { fillColor: [35, 91, 69] }, alternateRowStyles: { fillColor: [245, 248, 245] }, columnStyles: { 3: { halign: 'right' } }, margin: { left: 15, right: 15 } })
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 68
    doc.setDrawColor(222, 229, 223); doc.line(15, finalY + 7, 195, finalY + 7)
    doc.setTextColor(70, 82, 73); doc.setFontSize(10); doc.text('Cash total', 15, finalY + 17); doc.text(rupees(totals.cash), 195, finalY + 17, { align: 'right' })
    doc.text('Online total', 15, finalY + 25); doc.text(rupees(totals.online), 195, finalY + 25, { align: 'right' })
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(25, 55, 45); doc.text('Grand total', 15, finalY + 37); doc.text(rupees(grandTotal), 195, finalY + 37, { align: 'right' })
    doc.save(`monthly-expense-report-${monthKey(month)}.pdf`)
  }

  if (!authReady) return <main className="auth-screen"><div className="auth-card"><div className="brand-mark"><ReceiptText size={21} /></div><div className="loading-line" /><div className="loading-line short" /></div></main>

  if (!user && !demoMode) return <main className="auth-screen"><div className="auth-card"><div className="brand-mark"><ReceiptText size={21} /></div><p className="eyebrow">YOUR MONEY, IN FOCUS</p><h1>Monthly Expense Tracker</h1><p className="auth-copy">{authMode === 'forgot' ? 'Enter your email and we’ll send a secure link to reset your password.' : 'Sign in to keep your monthly spending organized and private.'}</p>{authMode === 'signin' && <button className="demo-launch" type="button" onClick={() => setDemoMode(true)}>Explore the sample dashboard</button>}{authMode !== 'forgot' && <><button className="google-button" type="button" onClick={() => void signInWithGoogle()} disabled={authBusy}><img src="https://thesvg.org/icons/google/default.svg" width="20" height="20" alt="" aria-hidden="true" />Continue with Google</button><div className="auth-divider"><span>or continue with email</span></div></>}<form className="auth-form" onSubmit={authenticate}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>{authMode !== 'forgot' && <label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" /><button type="button" className="password-visibility" onClick={() => setShowPassword(visible => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button></span></label>}{authMode === 'signin' && <button type="button" className="forgot-link" onClick={() => { setAuthMode('forgot'); setAuthMessage('') }}>Forgot password?</button>}{authMessage && <p className={authMessageSuccess ? 'auth-success' : 'form-error'} role={authMessageSuccess ? 'status' : 'alert'}>{authMessage}</p>}<button className="primary-button full-button" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'forgot' ? 'Send reset link' : authMode === 'signin' ? 'Sign in' : 'Create account'}</button></form><p className="auth-switch">{authMode === 'forgot' ? <button type="button" onClick={() => { setAuthMode('signin'); setAuthMessage('') }}>Back to sign in</button> : <>{authMode === 'signin' ? 'New to the tracker?' : 'Already have an account?'} <button type="button" onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); setAuthMessage('') }}>{authMode === 'signin' ? 'Create an account' : 'Sign in'}</button></>}</p><p className="privacy-note">Your expenses are private to your account.</p></div></main>

  return <main className={demoMode ? 'tracker-shell demo-mode' : 'tracker-shell'}>
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark"><ReceiptText size={20} /></span><span>Monthly Expense Tracker</span></a><div className="topbar-actions"><div className="month-picker"><button className="month-arrow" aria-label="Previous month" onClick={() => changeMonth(-1)}><ArrowLeft size={16} /></button><label className="month-select-wrap"><CalendarDays size={16} /><select aria-label="Select month" value={monthKey(month)} onChange={e => setMonth(parseMonth(e.target.value))}>{Array.from({ length: 36 }, (_, i) => { const date = new Date(new Date().getFullYear(), new Date().getMonth() - i, 1); return <option key={monthKey(date)} value={monthKey(date)}>{monthLabel(date)}</option> })}</select><ChevronDown size={14} className="select-chevron" /></label><button className="month-arrow" aria-label="Next month" onClick={() => changeMonth(1)} disabled={monthKey(month) >= monthKey(new Date())}><ArrowRight size={16} /></button></div><button className="share-button" onClick={copyLink}><Copy size={15} /><span>Copy Share Link</span></button><button className="icon-button signout-button" onClick={() => { if (demoMode) setDemoMode(false); else if (supabase) void supabase.auth.signOut() }} aria-label={demoMode ? 'Exit demo' : 'Sign out'}><LogOut size={17} /></button></div></header>

    <section className="welcome-row" id="top"><div><p className="eyebrow">{demoMode ? 'READ-ONLY SAMPLE' : 'YOUR MONTHLY OVERVIEW'}</p><h1>Good spending starts with <span>clarity.</span></h1><p className="welcome-subtitle">{demoMode ? 'Sample expenses only. Nothing is saved in preview mode.' : 'Every little expense, thoughtfully accounted for.'}</p></div><div className="month-chip"><CalendarDays size={15} />{monthLabel(month)}</div></section>

    <section className="form-card"><div className="section-heading"><div><span className="section-icon"><Plus size={17} /></span><div><h2>{editingId ? 'Edit expense' : 'Add an expense'}</h2><p>{editingId ? 'Make your changes below' : 'A quick note keeps your budget on track'}</p></div></div>{editingId && <button className="cancel-edit" onClick={() => { setEditingId(null); setDraft(freshDraft()); setFormError('') }}><X size={15} /> Cancel</button>}</div><form className="expense-form" onSubmit={saveExpense}><label className="field date-field">Date<input type="date" required value={draft.expense_date} onChange={e => setDraft({ ...draft, expense_date: e.target.value })} /></label><label className="field title-field">What was it for?<input type="text" required maxLength={120} placeholder="e.g., Groceries, Fuel, Electricity Bill" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label><label className="field amount-field">Amount<input type="number" min="0.01" step="0.01" required placeholder="0.00" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value })} /><span className="currency-prefix">₹</span></label><fieldset className="field mode-field"><legend>Paid with</legend><div className="mode-toggle"><button type="button" aria-pressed={draft.payment_mode === 'Cash'} className={draft.payment_mode === 'Cash' ? 'mode-option active cash-active' : 'mode-option'} onClick={() => setDraft({ ...draft, payment_mode: 'Cash' })}><Wallet size={15} />Cash</button><button type="button" aria-pressed={draft.payment_mode === 'Online'} className={draft.payment_mode === 'Online' ? 'mode-option active online-active' : 'mode-option'} onClick={() => setDraft({ ...draft, payment_mode: 'Online' })}><CreditCard size={15} />Online</button></div></fieldset><button className="primary-button submit-button" disabled={saving}>{saving ? 'Saving…' : editingId ? <><Check size={16} /> Update Expense</> : <><Plus size={17} /> Add Expense</>}</button></form>{formError && <p className="form-error" role="alert">{formError}</p>}</section>

    <section className="list-section"><div className="list-heading"><div><p className="eyebrow">YOUR ACTIVITY</p><h2>Expenses <span className="count-pill">{expenses.length}</span></h2></div><p className="sort-note"><ArrowDownToLine size={14} /> Newest first</p></div><div className="expense-list">{loading ? <div className="skeleton-list" aria-label="Loading expenses"><div /><div /><div /></div> : expenses.length === 0 ? <div className="empty-state"><span className="empty-icon"><Sparkles size={22} /></span><h3>A fresh month, a clean slate</h3><p>No expenses here yet. Add your first one above and your monthly picture will start to take shape.</p></div> : expenses.map(expense => <article className="expense-row" key={expense.id}><div className="date-tile"><span>{new Intl.DateTimeFormat('en-IN', { day: '2-digit' }).format(new Date(`${expense.expense_date}T00:00:00`))}</span><small>{new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(new Date(`${expense.expense_date}T00:00:00`))}</small></div><div className="expense-description"><h3>{expense.title}</h3><div className="expense-meta"><span>{dayLabel(expense.expense_date)}</span><span className={`payment-badge ${expense.payment_mode === 'Cash' ? 'cash-badge' : 'online-badge'}`}><span />{expense.payment_mode}</span></div></div><strong className="expense-amount">{rupees(Number(expense.amount))}</strong><div className="row-actions"><button className="icon-button" onClick={() => editExpense(expense)} aria-label={`Edit ${expense.title}`}><Edit2 size={16} /></button><button className="icon-button delete-button" onClick={() => void deleteExpense(expense)} aria-label={`Delete ${expense.title}`}><Trash2 size={16} /></button></div></article>)}</div></section>

    <section className="summary-card"><div className="summary-top"><div><p className="eyebrow">A LITTLE PERSPECTIVE</p><h2>Your month, summed up.</h2><p className="summary-month">{monthLabel(month)} · {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'}</p></div><span className="summary-symbol"><CircleDollarSign size={26} /></span></div><div className="metrics-grid"><div className="metric-box cash-metric"><span className="metric-label"><span className="metric-dot" />Cash spent</span><strong>{rupees(totals.cash)}</strong><small>Paid in person</small></div><div className="metric-box online-metric"><span className="metric-label"><span className="metric-dot" />Online spent</span><strong>{rupees(totals.online)}</strong><small>Card, UPI & transfers</small></div><div className="metric-box total-metric"><span className="metric-label">Grand total</span><strong>{rupees(grandTotal)}</strong><small>{monthLabel(month)}</small></div></div><button className="download-button" onClick={downloadBill} disabled={loading}><ArrowDownToLine size={17} /> Download Monthly Bill (PDF)</button></section>

    <footer className="page-footer"><span>Made for mindful money moments.</span><span><span className="footer-dot" />{demoMode ? 'Demo data only' : 'Synced securely'}</span></footer>
    {notice && <div className="toast" role="status"><Check size={16} />{notice}</div>}
  </main>
}
