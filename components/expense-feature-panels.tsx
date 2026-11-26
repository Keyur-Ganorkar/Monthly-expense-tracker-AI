'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Check, Copy, Plus, Users, Wallet } from 'lucide-react'
import { getBudgetNotification, isCurrentBudgetMonth } from '@/lib/financial-alerts'
import type { createClient } from '@/lib/supabase/client'

type SupabaseClient = ReturnType<typeof createClient>
export type HouseholdRole = 'owner' | 'editor' | 'viewer'
export type HouseholdRecord = { id: string; name: string; owner_id: string }
export type CategoryRecord = { id: string; household_id: string; name: string; color: string; archived: boolean }
export type BudgetRecord = { id: string; household_id: string; category_id: string | null; budget_month: string; amount: number }
export type RecurringRecord = { id: string; household_id: string; category_id: string | null; title: string; amount: number; payment_mode: 'Cash' | 'Online'; frequency: 'weekly' | 'monthly' | 'yearly'; next_due: string; active: boolean }
export type HouseholdMemberRecord = { household_id: string; user_id: string; role: HouseholdRole; created_at: string }
export type HouseholdInviteRecord = { id: string; household_id: string; role: 'editor' | 'viewer'; expires_at: string; created_at: string }
export type FeatureExpense = { expense_date: string; amount: number; category_id: string | null }

type Props = {
  supabase: SupabaseClient | null
  userId: string | null
  household: HouseholdRecord | null
  role: HouseholdRole | null
  categories: CategoryRecord[]
  budgets: BudgetRecord[]
  recurring: RecurringRecord[]
  members: HouseholdMemberRecord[]
  invites: HouseholdInviteRecord[]
  expenses: FeatureExpense[]
  month: Date
  demoMode: boolean
  financialAlertsEnabled: boolean
  onFinancialAlertsToggle: (enabled: boolean) => Promise<boolean>
  onReload: () => Promise<void>
  onNotice: (message: string) => void
  onSelectHousehold: (household: HouseholdRecord) => void
}

const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const currency = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount)
const canEdit = (role: HouseholdRole | null) => role === 'owner' || role === 'editor'

export function ExpenseFeaturePanels({ supabase, userId, household, role, categories, budgets, recurring, members, invites, expenses, month, demoMode, financialAlertsEnabled, onFinancialAlertsToggle, onReload, onNotice, onSelectHousehold }: Props) {
  const [budgetAmount, setBudgetAmount] = useState('')
  const [budgetCategory, setBudgetCategory] = useState('')
  const [categoryName, setCategoryName] = useState('')
  const [categoryColor, setCategoryColor] = useState('#4f7b5b')
  const [recurringTitle, setRecurringTitle] = useState('')
  const [recurringAmount, setRecurringAmount] = useState('')
  const [recurringMode, setRecurringMode] = useState<'Cash' | 'Online'>('Online')
  const [recurringFrequency, setRecurringFrequency] = useState<'weekly' | 'monthly' | 'yearly'>('monthly')
  const [recurringDate, setRecurringDate] = useState(() => new Date().toLocaleDateString('en-CA'))
  const [recurringCategory, setRecurringCategory] = useState('')
  const [editingRecurringId, setEditingRecurringId] = useState<string | null>(null)
  const [workspaceName, setWorkspaceName] = useState('')
  const [inviteRole, setInviteRole] = useState<'editor' | 'viewer'>('editor')
  const [inviteUrl, setInviteUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const notifiedBudgets = useRef(new Set<string>())

  const activeCategories = useMemo(() => categories.filter(category => !category.archived), [categories])
  const monthExpenses = useMemo(() => expenses.filter(expense => expense.expense_date.slice(0, 7) === monthKey(month)), [expenses, month])
  const budgetMonth = `${monthKey(month)}-01`
  const currentBudgets = useMemo(() => budgets.filter(budget => budget.budget_month.slice(0, 10) === budgetMonth), [budgets, budgetMonth])
  const budgetStatus = useMemo(() => currentBudgets.map(budget => {
    const spent = monthExpenses.reduce((total, expense) => total + (budget.category_id ? expense.category_id === budget.category_id ? Number(expense.amount) : 0 : Number(expense.amount)), 0)
    const category = categories.find(item => item.id === budget.category_id)
    const limit = Number(budget.amount)
    return { ...budget, spent, label: category?.name ?? 'Overall budget', percent: limit > 0 ? Math.min(100, Math.round(spent / limit * 100)) : 0, reached: limit > 0 && spent >= limit, exceeded: limit > 0 && spent > limit }
  }), [currentBudgets, monthExpenses, categories])
  const currentMonthKey = monthKey(new Date())
  const today = new Date()
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const overallBudget = budgetStatus.find(budget => !budget.category_id)
  const actualSpendToDate = monthExpenses.filter(expense => expense.expense_date <= today.toLocaleDateString('en-CA')).reduce((total, expense) => total + Number(expense.amount), 0)
  const daysRemaining = Math.max(1, daysInMonth - today.getDate())
  const projectedMonthEnd = daysInMonth > 0 && monthKey(month) === currentMonthKey ? actualSpendToDate / Math.max(1, today.getDate()) * daysInMonth : 0

  useEffect(() => {
    const today = new Date()
    if (!financialAlertsEnabled || demoMode || !isCurrentBudgetMonth(month, today) || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    for (const budget of budgetStatus) {
      const key = `${monthKey(month)}:${budget.id}`
      if (notifiedBudgets.current.has(key)) continue
      const notification = getBudgetNotification(budget)
      if (!notification) continue
      notifiedBudgets.current.add(key)
      new Notification(notification.title, { body: notification.body })
    }
  }, [budgetStatus, demoMode, financialAlertsEnabled, month])

  const saveBudget = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (demoMode || !supabase || !household || !canEdit(role)) return
    const amount = Number(budgetAmount)
    if (!Number.isFinite(amount) || amount <= 0) { onNotice('Enter a budget greater than zero.'); return }
    setBusy(true)
    const categoryId = budgetCategory || null
    const existing = currentBudgets.find(budget => budget.category_id === categoryId)
    const result = existing
      ? await supabase.from('monthly_budgets').update({ amount }).eq('id', existing.id)
      : await supabase.from('monthly_budgets').insert({ household_id: household.id, category_id: categoryId, budget_month: budgetMonth, amount })
    setBusy(false)
    if (result.error) { onNotice('This budget could not be saved. Please try again.'); return }
    setBudgetAmount('')
    onNotice(existing ? 'Budget updated' : 'Budget added')
    await onReload()
  }

  const deleteBudget = async (budget: BudgetRecord) => {
    if (!supabase || !window.confirm('Remove this monthly budget? Expense history will not be affected.')) return
    const { error } = await supabase.from('monthly_budgets').delete().eq('id', budget.id)
    if (error) onNotice('The budget could not be removed.')
    else { onNotice('Budget removed'); await onReload() }
  }

  const addCategory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = categoryName.trim()
    if (!supabase || !household || !canEdit(role) || !name) return
    setBusy(true)
    const { error } = await supabase.from('expense_categories').insert({ household_id: household.id, name, color: categoryColor })
    setBusy(false)
    if (error) { onNotice(error.code === '23505' ? 'That category already exists.' : 'The category could not be added.'); return }
    setCategoryName('')
    onNotice('Category added')
    await onReload()
  }

  const archiveCategory = async (category: CategoryRecord) => {
    if (!supabase || !canEdit(role)) return
    const { error } = await supabase.from('expense_categories').update({ archived: !category.archived }).eq('id', category.id)
    if (error) onNotice('The category could not be updated.')
    else { onNotice(category.archived ? 'Category restored' : 'Category archived'); await onReload() }
  }

  const addRecurring = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !household || !userId || !canEdit(role)) return
    const amount = Number(recurringAmount)
    if (!recurringTitle.trim() || !Number.isFinite(amount) || amount <= 0 || !recurringDate) { onNotice('Complete the recurring expense details first.'); return }
    const due = new Date(`${recurringDate}T00:00:00`)
    setBusy(true)
    const payload = {
      category_id: recurringCategory || null,
      title: recurringTitle.trim().slice(0, 120),
      amount,
      payment_mode: recurringMode,
      frequency: recurringFrequency,
      next_due: recurringDate,
      schedule_day: due.getDate(),
      schedule_month: recurringFrequency === 'yearly' ? due.getMonth() + 1 : null,
    }
    const result = editingRecurringId
      ? await supabase.from('recurring_expenses').update(payload).eq('id', editingRecurringId)
      : await supabase.from('recurring_expenses').insert({ ...payload, household_id: household.id, created_by: userId })
    setBusy(false)
    if (result.error) { onNotice('The recurring expense could not be saved.'); return }
    setRecurringTitle('')
    setRecurringAmount('')
    setRecurringCategory('')
    setEditingRecurringId(null)
    onNotice(editingRecurringId ? 'Recurring schedule updated' : 'Recurring expense saved')
    await onReload()
  }

  const editRecurring = (item: RecurringRecord) => {
    setEditingRecurringId(item.id)
    setRecurringTitle(item.title)
    setRecurringAmount(String(item.amount))
    setRecurringMode(item.payment_mode)
    setRecurringFrequency(item.frequency)
    setRecurringDate(item.next_due)
    setRecurringCategory(item.category_id ?? '')
  }

  const deleteRecurring = async (item: RecurringRecord) => {
    if (!supabase || !window.confirm(`Delete the ${item.title} recurring schedule? Existing expenses will stay in your history.`)) return
    const { error } = await supabase.from('recurring_expenses').delete().eq('id', item.id)
    if (error) onNotice('The recurring schedule could not be deleted.')
    else { if (editingRecurringId === item.id) setEditingRecurringId(null); onNotice('Recurring schedule deleted'); await onReload() }
  }

  const toggleRecurring = async (item: RecurringRecord) => {
    if (!supabase) return
    const { error } = await supabase.from('recurring_expenses').update({ active: !item.active }).eq('id', item.id)
    if (error) onNotice('The recurring schedule could not be updated.')
    else { onNotice(item.active ? 'Recurring schedule paused' : 'Recurring schedule resumed'); await onReload() }
  }

  const addDueExpenses = async () => {
    if (!supabase || !household) return
    setBusy(true)
    const { data, error } = await supabase.rpc('add_due_recurring_expenses', { p_household_id: household.id })
    setBusy(false)
    if (error) { onNotice('Due expenses could not be added. Please try again.'); return }
    const count = Number(data ?? 0)
    onNotice(count ? `${count} recurring ${count === 1 ? 'expense added' : 'expenses added'}` : 'No recurring expenses are due yet')
    await onReload()
  }

  const createHousehold = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    const name = workspaceName.trim()
    if (!name) { onNotice('Enter a household name.'); return }
    setBusy(true)
    const { data, error } = await supabase.rpc('create_household', { p_name: name })
    setBusy(false)
    if (error || typeof data !== 'string') { onNotice('A household could not be created. Please try again.'); return }
    setWorkspaceName('')
    onSelectHousehold({ id: data, name, owner_id: userId ?? '' })
    onNotice('Household created')
    await onReload()
  }

  const createInvite = async () => {
    if (!supabase || !household || role !== 'owner') return
    setBusy(true)
    const { data, error } = await supabase.rpc('create_household_invite', { p_household_id: household.id, p_role: inviteRole })
    setBusy(false)
    if (error || typeof data !== 'string') { onNotice('An invite link could not be created.'); return }
    const url = new URL(window.location.href)
    url.searchParams.set('invite', data)
    const value = url.toString()
    setInviteUrl(value)
    try { await navigator.clipboard.writeText(value); onNotice('Invite link copied. It expires in 7 days.') }
    catch { onNotice('Invite created. Copy the link below to share it.') }
    await onReload()
  }

  const copyInvite = async () => {
    try { await navigator.clipboard.writeText(inviteUrl); onNotice('Invite link copied') }
    catch { onNotice('Copy the invitation link from the field below.') }
  }

  const updateMemberRole = async (member: HouseholdMemberRecord, nextRole: 'editor' | 'viewer') => {
    if (!supabase) return
    const { error } = await supabase.from('household_memberships').update({ role: nextRole }).eq('household_id', member.household_id).eq('user_id', member.user_id)
    if (error) onNotice('The member role could not be changed.')
    else { onNotice('Member role updated'); await onReload() }
  }

  const removeMember = async (member: HouseholdMemberRecord) => {
    if (!supabase || !window.confirm('Remove this person from the household? They will no longer see shared expenses.')) return
    const { error } = await supabase.from('household_memberships').delete().eq('household_id', member.household_id).eq('user_id', member.user_id)
    if (error) onNotice('This member could not be removed.')
    else { onNotice('Member removed'); await onReload() }
  }

  const revokeInvite = async (invite: HouseholdInviteRecord) => {
    if (!supabase) return
    const { error } = await supabase.from('household_invites').delete().eq('id', invite.id)
    if (error) onNotice('This invite could not be revoked.')
    else { onNotice('Invite revoked'); await onReload() }
  }

  return <section className="feature-panels" aria-label="Budget and household tools">
    <details className="feature-guide">
      <summary><h2>Make the tracker work for you</h2><span aria-hidden="true">+</span></summary>
      <ul>
        <li><strong>Monthly budget:</strong> Open the panel, choose an overall or category limit, and save it for the month selected above.</li>
        <li><strong>Categories:</strong> Add your own labels here, then choose one when adding an expense.</li>
        <li><strong>Recurring:</strong> Save a schedule with its next due date, then choose “Add due expenses” when you want due items added. Schedules do not post automatically.</li>
        <li><strong>Shared household:</strong> Owners create an invite link in the panel below. Share it with household members and choose editor or view-only access.</li>
      </ul>
    </details>
    <details className="feature-panel" id="budget-panel">
      <summary><span className="feature-panel-icon"><Wallet size={16} /></span><span><strong>Monthly budgets</strong><small>{budgetStatus.length ? `${budgetStatus.length} active for ${month.toLocaleDateString('en-IN', { month: 'short' })}` : 'Set a limit and keep spending in view'}</small></span><span className="feature-chevron" aria-hidden="true">+</span></summary>
      <div className="feature-panel-content">
        {budgetStatus.length ? <div className="budget-list">{budgetStatus.map(budget => <div className="budget-item" key={budget.id}><div className="budget-item-heading"><strong>{budget.label}</strong><span>{currency(budget.spent)} / {currency(Number(budget.amount))}</span>{!demoMode && canEdit(role) && <button type="button" className="text-action danger-action" onClick={() => void deleteBudget(budget)}>Remove</button>}</div><div className={`budget-track ${budget.percent >= 100 ? 'over-budget' : budget.percent >= 80 ? 'near-budget' : ''}`} role="progressbar" aria-label={`${budget.label} budget used`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={budget.percent}><span style={{ width: `${budget.percent}%` }} /></div><small className={budget.reached ? 'budget-alert' : budget.percent >= 80 ? 'budget-warning' : ''} role={budget.reached || budget.percent >= 80 ? 'status' : undefined}>{budget.exceeded ? `Over budget by ${currency(budget.spent - Number(budget.amount))}. Limit: ${currency(Number(budget.amount))}.` : budget.reached ? `Budget limit reached: ${currency(budget.spent)} of ${currency(Number(budget.amount))} spent.` : budget.percent >= 80 ? `${budget.percent}% used; ${currency(Number(budget.amount) - budget.spent)} remaining.` : `${budget.percent}% used this month`}</small></div>)}</div> : <p className="feature-empty">No budgets yet for {month.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}.</p>}
        {!demoMode && canEdit(role) && <form className="feature-inline-form" onSubmit={saveBudget}><label>Budget for<select value={budgetCategory} onChange={event => setBudgetCategory(event.target.value)}><option value="">Overall month</option>{activeCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>Limit<input type="number" min="0.01" step="0.01" required value={budgetAmount} onChange={event => setBudgetAmount(event.target.value)} placeholder="₹ 0.00" /></label><button className="primary-button" disabled={busy}><Plus size={15} /> Save budget</button></form>}
        {overallBudget && monthKey(month) === currentMonthKey && <div className="budget-guidance"><div><span>Safe to spend</span><strong>{currency(Math.max(0, Number(overallBudget.amount) - actualSpendToDate))}</strong><small>About {currency(Math.max(0, Number(overallBudget.amount) - actualSpendToDate) / daysRemaining)} per day for {daysRemaining} days</small></div><div><span>Month-end estimate</span><strong>{currency(projectedMonthEnd)}</strong><small>{projectedMonthEnd > Number(overallBudget.amount) ? 'At this pace, spending may exceed your limit.' : 'Based on spending so far this month.'}</small></div></div>}
        {!demoMode && <button type="button" className="alert-preference" aria-pressed={financialAlertsEnabled} onClick={() => void onFinancialAlertsToggle(!financialAlertsEnabled)}>{financialAlertsEnabled ? 'Turn off private browser alerts' : 'Enable private budget & bill alerts'}</button>}
        {demoMode && <p className="feature-empty">Budgets and alerts are available when you sign in; demo changes aren’t saved.</p>}
      </div>
    </details>

    <details className="feature-panel" id="category-panel">
      <summary><span className="feature-panel-icon"><ArrowUpRight size={16} /></span><span><strong>Categories</strong><small>{activeCategories.length} available · add custom labels</small></span><span className="feature-chevron" aria-hidden="true">+</span></summary>
      <div className="feature-panel-content">
        <div className="category-chips">{categories.map(category => <span key={category.id} className={category.archived ? 'category-chip archived' : 'category-chip'}><i style={{ backgroundColor: category.color }} />{category.name}{!demoMode && canEdit(role) && <button type="button" onClick={() => void archiveCategory(category)} aria-label={`${category.archived ? 'Restore' : 'Archive'} ${category.name}`}>{category.archived ? 'Restore' : 'Archive'}</button>}</span>)}</div>
        {!demoMode && canEdit(role) && <form className="category-form" onSubmit={addCategory}><label>New category<input required maxLength={40} value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="e.g. Pets" /></label><label className="color-field">Color<input type="color" aria-label="Category color" value={categoryColor} onChange={event => setCategoryColor(event.target.value)} /></label><button className="primary-button" disabled={busy}><Plus size={15} /> Add</button></form>}
        {demoMode && <p className="feature-empty">Custom categories are saved to your account, not the demo.</p>}
      </div>
    </details>

    <details className="feature-panel">
      <summary><span className="feature-panel-icon"><Check size={16} /></span><span><strong>Recurring expenses</strong><small>{recurring.filter(item => item.active).length} active schedule{recurring.filter(item => item.active).length === 1 ? '' : 's'}</small></span><span className="feature-chevron" aria-hidden="true">+</span></summary>
      <div className="feature-panel-content">
        {!demoMode && canEdit(role) && <><form className="recurring-form" onSubmit={addRecurring}><label>Expense<input required maxLength={120} value={recurringTitle} onChange={event => setRecurringTitle(event.target.value)} placeholder="Rent, phone plan…" /></label><div className="recurring-form-row"><label>Amount<input type="number" min="0.01" step="0.01" required value={recurringAmount} onChange={event => setRecurringAmount(event.target.value)} placeholder="0.00" /></label><label>Frequency<select value={recurringFrequency} onChange={event => setRecurringFrequency(event.target.value as typeof recurringFrequency)}><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label></div><div className="recurring-form-row"><label>Next due<input type="date" required value={recurringDate} onChange={event => setRecurringDate(event.target.value)} /></label><label>Category<select value={recurringCategory} onChange={event => setRecurringCategory(event.target.value)}><option value="">Uncategorized</option>{activeCategories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div><label>Payment method<select value={recurringMode} onChange={event => setRecurringMode(event.target.value as typeof recurringMode)}><option>Online</option><option>Cash</option></select></label><button className="primary-button" disabled={busy}><Plus size={15} /> {editingRecurringId ? 'Update schedule' : 'Save schedule'}</button>{editingRecurringId && <button type="button" className="secondary-action" onClick={() => { setEditingRecurringId(null); setRecurringTitle(''); setRecurringAmount(''); setRecurringCategory('') }}>Cancel edit</button>}</form><button type="button" className="secondary-action due-action" onClick={() => void addDueExpenses()} disabled={busy || !recurring.some(item => item.active && item.next_due <= new Date().toLocaleDateString('en-CA'))}>Add due expenses</button></>}
        {recurring.length ? <div className="recurring-list">{recurring.map(item => <div className={`recurring-item ${item.active ? '' : 'paused'}`} key={item.id}><div><strong>{item.title}</strong><span>{currency(Number(item.amount))} · {item.frequency} · next {new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${item.next_due}T00:00:00`))}</span></div>{!demoMode && canEdit(role) && <div className="recurring-actions"><button type="button" className="text-action" onClick={() => editRecurring(item)}>Edit</button><button type="button" className="secondary-action" onClick={() => void toggleRecurring(item)}>{item.active ? 'Pause' : 'Resume'}</button><button type="button" className="text-action danger-action" onClick={() => void deleteRecurring(item)}>Delete</button></div>}</div>)}</div> : <p className="feature-empty">No recurring expenses yet. Add a schedule and generate due items when you’re ready.</p>}
        <p className="feature-footnote">Schedules never post automatically. “Add due expenses” creates each due entry once.</p>
        {demoMode && <p className="feature-empty">Recurring schedules are available when you sign in.</p>}
      </div>
    </details>

    <details className="feature-panel household-panel" id="household-panel">
      <summary><span className="feature-panel-icon"><Users size={16} /></span><span><strong>Shared household</strong><small>{household ? `${household.name} · ${role ?? 'member'}` : 'Share a budget with family or teammates'}</small></span><span className="feature-chevron" aria-hidden="true">+</span></summary>
      <div className="feature-panel-content">
        {household && <><p className="feature-help">Invite people as editors to manage expenses, or viewers to see reports without changing anything.</p><div className="member-list">{members.map(member => <div className="member-row" key={member.user_id}><span className="member-avatar" aria-hidden="true">{member.role === 'owner' ? 'O' : member.role === 'editor' ? 'E' : 'V'}</span><span className="member-identity"><strong>{member.user_id === userId ? 'You' : `Member ${member.user_id.slice(0, 8)}`}</strong><small>Joined {new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(member.created_at))}</small></span>{role === 'owner' && member.role !== 'owner' ? <><select aria-label={`Role for member ${member.user_id.slice(0, 8)}`} value={member.role} onChange={event => void updateMemberRole(member, event.target.value as 'editor' | 'viewer')}><option value="editor">Editor</option><option value="viewer">Viewer</option></select><button type="button" className="text-action danger-action" onClick={() => void removeMember(member)}>Remove</button></> : <span className="role-badge">{member.role}</span>}</div>)}</div></>}
        {role === 'owner' && household && <div className="invite-box"><label>Invite as<select value={inviteRole} onChange={event => setInviteRole(event.target.value as 'editor' | 'viewer')}><option value="editor">Editor</option><option value="viewer">Viewer</option></select></label><button type="button" className="primary-button" onClick={() => void createInvite()} disabled={busy}><Users size={15} /> Create invite link</button>{inviteUrl && <div className="invite-link-row"><input aria-label="Household invite link" readOnly value={inviteUrl} onFocus={event => event.currentTarget.select()} /><button type="button" className="secondary-action" onClick={() => void copyInvite()} aria-label="Copy invite link"><Copy size={15} /></button></div>}<small>Invite links expire after 7 days and can be revoked below.</small></div>}
        {role === 'owner' && invites.length > 0 && <div className="pending-invites"><h3>Pending invites</h3>{invites.map(invite => <div className="pending-invite" key={invite.id}><span>{invite.role} · expires {new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(invite.expires_at))}</span><button type="button" className="text-action danger-action" onClick={() => void revokeInvite(invite)}>Revoke</button></div>)}</div>}
        {!demoMode && <form className="create-household-form" onSubmit={createHousehold}><label>Create another household<input required maxLength={60} value={workspaceName} onChange={event => setWorkspaceName(event.target.value)} placeholder="e.g. Shared home" /></label><button type="submit" className="secondary-action" disabled={busy}><Plus size={14} /> Create</button></form>}
        {demoMode && <p className="feature-empty">Sharing is available with a signed-in account.</p>}
      </div>
    </details>
  </section>
}
