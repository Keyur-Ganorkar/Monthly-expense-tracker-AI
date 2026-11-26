'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, CalendarClock, Check, Plus, Trash2 } from 'lucide-react'
import type { createClient } from '@/lib/supabase/client'
import type { CategoryRecord, HouseholdRole } from '@/components/expense-feature-panels'

type SupabaseClient = ReturnType<typeof createClient>
export type IncomeRecord = { id: string; household_id: string; created_by: string; income_date: string; title: string; amount: number; note: string | null; created_at: string }
export type BillScheduleRecord = { id: string; household_id: string; created_by: string; category_id: string | null; title: string; amount: number; payment_mode: 'Cash' | 'Online'; frequency: 'once' | 'weekly' | 'monthly' | 'yearly'; next_due: string; schedule_day: number; schedule_month: number | null; active: boolean; created_at: string }

type Props = {
  supabase: SupabaseClient | null
  userId: string | null
  householdId: string | null
  role: HouseholdRole | null
  categories: CategoryRecord[]
  incomes: IncomeRecord[]
  bills: BillScheduleRecord[]
  expenses: { expense_date: string; amount: number }[]
  month: Date
  demoMode: boolean
  financialAlertsEnabled: boolean
  onReload: () => Promise<void>
  onNotice: (message: string) => void
}

const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const monthInputDate = (month: Date) => monthKey(month) === monthKey(new Date()) ? new Date().toLocaleDateString('en-CA') : `${monthKey(month)}-01`
const currency = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount)
const canEdit = (role: HouseholdRole | null) => role === 'owner' || role === 'editor'
const demoIncome: IncomeRecord[] = [{ id: 'demo-income', household_id: 'demo', created_by: 'demo', income_date: monthInputDate(new Date()), title: 'Monthly salary', amount: 65000, note: null, created_at: new Date().toISOString() }]
const demoBills: BillScheduleRecord[] = [{ id: 'demo-rent', household_id: 'demo', created_by: 'demo', category_id: null, title: 'Home rent', amount: 18000, payment_mode: 'Online', frequency: 'monthly', next_due: `${monthKey(new Date())}-28`, schedule_day: 28, schedule_month: null, active: true, created_at: new Date().toISOString() }]

export function ExpenseCashflowPanel({ supabase, userId, householdId, role, categories, incomes, bills, expenses, month, demoMode, financialAlertsEnabled, onReload, onNotice }: Props) {
  const [incomeTitle, setIncomeTitle] = useState('')
  const [incomeAmount, setIncomeAmount] = useState('')
  const [incomeDate, setIncomeDate] = useState(() => monthInputDate(month))
  const [billTitle, setBillTitle] = useState('')
  const [billAmount, setBillAmount] = useState('')
  const [billDate, setBillDate] = useState(() => monthInputDate(month))
  const [billFrequency, setBillFrequency] = useState<BillScheduleRecord['frequency']>('monthly')
  const [billMode, setBillMode] = useState<'Cash' | 'Online'>('Online')
  const [billCategory, setBillCategory] = useState('')
  const [busy, setBusy] = useState(false)
  const notifiedBills = useRef(new Set<string>())
  const visibleIncomes = demoMode ? demoIncome : incomes
  const visibleBills = demoMode ? demoBills : bills
  const monthIncomes = useMemo(() => visibleIncomes.filter(item => item.income_date.slice(0, 7) === monthKey(month)), [visibleIncomes, month])
  const monthExpenses = useMemo(() => expenses.filter(item => item.expense_date.slice(0, 7) === monthKey(month)).reduce((total, item) => total + Number(item.amount), 0), [expenses, month])
  const monthBills = useMemo(() => visibleBills.filter(item => item.active && item.next_due.slice(0, 7) === monthKey(month)).reduce((total, item) => total + Number(item.amount), 0), [visibleBills, month])
  const totalIncome = monthIncomes.reduce((total, item) => total + Number(item.amount), 0)
  const plannedBalance = totalIncome - monthExpenses - monthBills
  const sortedBills = useMemo(() => [...visibleBills].sort((a, b) => a.next_due.localeCompare(b.next_due)), [visibleBills])

  useEffect(() => {
    if (!financialAlertsEnabled || demoMode || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    const today = new Date()
    const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
    for (const bill of sortedBills) {
      if (!bill.active) continue
      const [year, monthNumber, day] = bill.next_due.split('-').map(Number)
      const daysUntilDue = Math.round((Date.UTC(year, monthNumber - 1, day) - todayUtc) / 86_400_000)
      const key = `${bill.id}:${bill.next_due}`
      if (daysUntilDue >= 0 && daysUntilDue <= 3 && !notifiedBills.current.has(key)) {
        notifiedBills.current.add(key)
        new Notification('Upcoming bill', { body: 'A household bill is due soon. Open the tracker to review it.' })
      }
    }
  }, [demoMode, financialAlertsEnabled, sortedBills])

  const addIncome = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(incomeAmount)
    if (!supabase || !userId || !householdId || !canEdit(role) || !incomeTitle.trim() || !Number.isFinite(amount) || amount <= 0) return
    setBusy(true)
    const { error } = await supabase.from('household_income').insert({ household_id: householdId, created_by: userId, income_date: incomeDate, title: incomeTitle.trim().slice(0, 120), amount })
    setBusy(false)
    if (error) { onNotice('Income could not be saved. Please try again.'); return }
    setIncomeTitle('')
    setIncomeAmount('')
    onNotice('Income added')
    await onReload()
  }

  const removeIncome = async (income: IncomeRecord) => {
    if (!supabase || !window.confirm(`Remove ${income.title} from income records?`)) return
    const { error } = await supabase.from('household_income').delete().eq('id', income.id)
    if (error) onNotice('Income could not be removed.')
    else { onNotice('Income removed'); await onReload() }
  }

  const addBill = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const amount = Number(billAmount)
    if (!supabase || !userId || !householdId || !canEdit(role) || !billTitle.trim() || !Number.isFinite(amount) || amount <= 0 || !billDate) return
    const due = new Date(`${billDate}T00:00:00`)
    setBusy(true)
    const { error } = await supabase.from('bill_schedules').insert({
      household_id: householdId,
      created_by: userId,
      category_id: billCategory || null,
      title: billTitle.trim().slice(0, 120),
      amount,
      payment_mode: billMode,
      frequency: billFrequency,
      next_due: billDate,
      schedule_day: due.getDate(),
      schedule_month: billFrequency === 'yearly' ? due.getMonth() + 1 : null,
    })
    setBusy(false)
    if (error) { onNotice('Bill could not be saved. Please try again.'); return }
    setBillTitle('')
    setBillAmount('')
    setBillCategory('')
    onNotice('Upcoming bill saved')
    await onReload()
  }

  const markPaid = async (bill: BillScheduleRecord) => {
    if (!supabase) return
    setBusy(true)
    const { error } = await supabase.rpc('mark_bill_paid', { p_bill_id: bill.id })
    setBusy(false)
    if (error) { onNotice('This bill could not be marked paid. It may already have been recorded.'); return }
    onNotice('Bill recorded as an expense')
    await onReload()
  }

  const toggleBill = async (bill: BillScheduleRecord) => {
    if (!supabase) return
    const { error } = await supabase.from('bill_schedules').update({ active: !bill.active }).eq('id', bill.id)
    if (error) onNotice('Bill schedule could not be updated.')
    else { onNotice(bill.active ? 'Bill paused' : 'Bill resumed'); await onReload() }
  }

  const deleteBill = async (bill: BillScheduleRecord) => {
    if (!supabase || !window.confirm(`Delete the ${bill.title} bill schedule? Existing expense history will remain.`)) return
    const { error } = await supabase.from('bill_schedules').delete().eq('id', bill.id)
    if (error) onNotice('Bill could not be removed.')
    else { onNotice('Bill schedule removed'); await onReload() }
  }

  return <section className="cashflow-section" aria-labelledby="cashflow-title">
    <div className="cashflow-heading"><div><p className="eyebrow">PLAN AHEAD</p><h2 id="cashflow-title">Income &amp; upcoming bills</h2><p>See what is coming in and what still needs to go out.</p></div><CalendarClock size={21} aria-hidden="true" /></div>
    <div className="cashflow-summary" aria-live="polite">
      <div><span>Income this month</span><strong>{currency(totalIncome)}</strong></div>
      <div><span>Spent so far</span><strong>{currency(monthExpenses)}</strong></div>
      <div><span>Bills due this month</span><strong>{currency(monthBills)}</strong></div>
      <div className={plannedBalance < 0 ? 'cashflow-negative' : 'cashflow-positive'}><span>After planned bills</span><strong>{currency(plannedBalance)}</strong></div>
    </div>
    {demoMode && <p className="feature-footnote">Sample income and bills are for preview only; nothing is saved.</p>}
    {!demoMode && canEdit(role) && <div className="cashflow-forms">
      <form className="cashflow-form" onSubmit={addIncome}><h3><ArrowDownLeft size={15} /> Add income</h3><label>Source or description<input value={incomeTitle} onChange={event => setIncomeTitle(event.target.value)} maxLength={120} required placeholder="Salary, freelance…" /></label><div className="cashflow-form-row"><label>Amount<input type="number" min="0.01" step="0.01" value={incomeAmount} onChange={event => setIncomeAmount(event.target.value)} required placeholder="0.00" /></label><label>Received on<input type="date" value={incomeDate} onChange={event => setIncomeDate(event.target.value)} required /></label></div><button className="primary-button" disabled={busy}><Plus size={14} /> Save income</button></form>
      <form className="cashflow-form" onSubmit={addBill}><h3><ArrowUpRight size={15} /> Schedule a bill</h3><label>Bill<input value={billTitle} onChange={event => setBillTitle(event.target.value)} maxLength={120} required placeholder="Rent, utilities…" /></label><div className="cashflow-form-row"><label>Amount<input type="number" min="0.01" step="0.01" value={billAmount} onChange={event => setBillAmount(event.target.value)} required placeholder="0.00" /></label><label>Next due<input type="date" value={billDate} onChange={event => setBillDate(event.target.value)} required /></label></div><div className="cashflow-form-row"><label>Repeats<select value={billFrequency} onChange={event => setBillFrequency(event.target.value as BillScheduleRecord['frequency'])}><option value="once">One time</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label><label>Category<select value={billCategory} onChange={event => setBillCategory(event.target.value)}><option value="">Uncategorized</option>{categories.filter(category => !category.archived).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div><label>Payment method<select value={billMode} onChange={event => setBillMode(event.target.value as typeof billMode)}><option value="Online">Online</option><option value="Cash">Cash</option></select></label><button className="primary-button" disabled={busy}><Plus size={14} /> Save bill</button></form>
    </div>}
    <div className="cashflow-lists">
      <div className="cashflow-list"><h3>Income for {month.toLocaleDateString('en-IN', { month: 'long' })}</h3>{monthIncomes.length ? monthIncomes.map(income => <div className="cashflow-item" key={income.id}><div><strong>{income.title}</strong><small>{income.income_date}</small></div><strong>{currency(Number(income.amount))}</strong>{!demoMode && canEdit(role) && <button className="icon-button" type="button" aria-label={`Remove ${income.title}`} onClick={() => void removeIncome(income)}><Trash2 size={14} /></button>}</div>) : <p className="feature-empty">No income recorded for this month.</p>}</div>
      <div className="cashflow-list"><h3>Upcoming bills</h3>{sortedBills.length ? sortedBills.map(bill => <div className={`cashflow-item bill-item ${bill.active ? '' : 'paused'}`} key={bill.id}><div><strong>{bill.title}</strong><small>{bill.next_due} · {bill.frequency === 'once' ? bill.active ? 'one time' : 'recorded' : bill.frequency}</small></div><strong>{currency(Number(bill.amount))}</strong>{!demoMode && canEdit(role) && <div className="bill-actions">{bill.active && <button type="button" className="secondary-action" disabled={busy} onClick={() => void markPaid(bill)}><Check size={13} /> Mark paid</button>}{bill.frequency !== 'once' && <button type="button" className="text-action" onClick={() => void toggleBill(bill)}>{bill.active ? 'Pause' : 'Resume'}</button>}<button type="button" className="icon-button" aria-label={`Delete ${bill.title} schedule`} onClick={() => void deleteBill(bill)}><Trash2 size={14} /></button></div>}</div>) : <p className="feature-empty">No upcoming bills. Add a schedule above to plan ahead.</p>}</div>
    </div>
    {!demoMode && role === 'viewer' && <p className="feature-footnote">You have view-only access to household income and bill plans.</p>}
  </section>
}
