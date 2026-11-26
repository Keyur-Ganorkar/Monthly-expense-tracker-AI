'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ExpenseTrendChart } from '@/components/expense-trend-chart'
import { ExpenseAnnualSummary } from '@/components/expense-annual-summary'
import { ExpenseFeaturePanels, type BudgetRecord, type CategoryRecord, type HouseholdInviteRecord, type HouseholdMemberRecord, type HouseholdRecord, type HouseholdRole, type RecurringRecord } from '@/components/expense-feature-panels'
import { ExpenseCashflowPanel, type BillScheduleRecord, type IncomeRecord } from '@/components/expense-cashflow-panel'
import { ExpenseImportPanel } from '@/components/expense-import-panel'
import { ExpenseActivityPanel, type ExpenseActivityRecord } from '@/components/expense-activity-panel'
import { SharedLedgerMark } from '@/components/shared-ledger-mark'
import { ExpenseInsightCoach } from '@/components/expense-insight-coach'
import type { User } from '@supabase/supabase-js'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown,
  CircleDollarSign, Copy, CreditCard, Edit2, Eye, EyeOff, ExternalLink, FileText, Info, LogOut, MessageSquare, Plus,
  Monitor, Moon, Search, Sparkles, Star, Sun, Trash2, UserRound, Wallet, X,
  House, List, ChartNoAxesCombined, SlidersHorizontal,
} from 'lucide-react'

type Expense = {
  id: string
  created_at: string
  expense_date: string
  title: string
  amount: number
  payment_mode: 'Cash' | 'Online'
  user_id: string | null
  household_id: string
  category_id: string | null
  recurring_schedule_id: string | null
  recurring_occurrence_date: string | null
  receipt_path: string | null
  receipt_file_name: string | null
  receipt_content_type: string | null
  receipt_size: number | null
}

type ExpenseDraft = { expense_date: string; title: string; amount: string; payment_mode: 'Cash' | 'Online'; category_id: string }
const freshDraft = (): ExpenseDraft => ({ expense_date: new Date().toLocaleDateString('en-CA'), title: '', amount: '', payment_mode: 'Online', category_id: '' })
const freshDraftForMonth = (date: Date): ExpenseDraft => {
  const draft = freshDraft()
  return { ...draft, expense_date: monthKey(date) === monthKey(new Date()) ? draft.expense_date : `${monthKey(date)}-01` }
}
const sampleExpensesForMonth = (date: Date): Expense[] => {
  const key = monthKey(date)
  const createdAt = new Date(`${key}-20T12:00:00`).toISOString()
  return [
    { id: 'demo-groceries', created_at: createdAt, expense_date: `${key}-20`, title: 'Weekly groceries', amount: 1840, payment_mode: 'Online', user_id: 'demo', household_id: 'demo', category_id: 'demo-food', recurring_schedule_id: null, recurring_occurrence_date: null, receipt_path: null, receipt_file_name: null, receipt_content_type: null, receipt_size: null },
    { id: 'demo-transit', created_at: createdAt, expense_date: `${key}-14`, title: 'Metro card top-up', amount: 300, payment_mode: 'Cash', user_id: 'demo', household_id: 'demo', category_id: 'demo-transport', recurring_schedule_id: null, recurring_occurrence_date: null, receipt_path: null, receipt_file_name: null, receipt_content_type: null, receipt_size: null },
    { id: 'demo-coffee', created_at: createdAt, expense_date: `${key}-08`, title: 'Coffee with friends', amount: 420, payment_mode: 'Online', user_id: 'demo', household_id: 'demo', category_id: 'demo-food', recurring_schedule_id: null, recurring_occurrence_date: null, receipt_path: null, receipt_file_name: null, receipt_content_type: null, receipt_size: null },
  ]
}
const demoCategories: CategoryRecord[] = [
  { id: 'demo-food', household_id: 'demo', name: 'Food', color: '#b27b48', archived: false },
  { id: 'demo-transport', household_id: 'demo', name: 'Transport', color: '#4c7f9c', archived: false },
  { id: 'demo-shopping', household_id: 'demo', name: 'Shopping', color: '#c18b4b', archived: false },
]
const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const parseMonth = (value: string) => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return new Date()
  const [year, month] = value.split('-').map(Number)
  return new Date(year, month - 1, 1)
}
const rupees = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount)
const monthLabel = (date: Date) => new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(date)
const dayLabel = (value: string) => new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`))
type ViewScope = 'month' | 'year' | 'all' | 'custom'
type ThemeMode = 'light' | 'dark' | 'system'
const defaultRangeStart = (date: Date) => `${date.getFullYear()}-01-01`
const defaultRangeEnd = (date: Date) => `${date.getFullYear()}-12-31`
const authRedirectUrl = (next: string) => {
  const url = new URL(process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback`)
  url.searchParams.set('next', next)
  return url.toString()
}

export function ExpenseTracker() {
  const [supabase, setSupabase] = useState<ReturnType<typeof createClient> | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [themeMode, setThemeMode] = useState<ThemeMode>('system')
  const [activeTab, setActiveTab] = useState<'home' | 'activity' | 'insights' | 'manage'>('home')
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'forgot'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [demoMode, setDemoMode] = useState(false)
  const [onboardingDismissed, setOnboardingDismissed] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [authMessage, setAuthMessage] = useState('')
  const [authMessageSuccess, setAuthMessageSuccess] = useState(false)
  const [month, setMonth] = useState(() => parseMonth(typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('month') ?? ''))
  const [viewScope, setViewScope] = useState<ViewScope>(() => typeof window === 'undefined' ? 'month' : (new URLSearchParams(window.location.search).get('scope') as ViewScope) || 'month')
  const [rangeStart, setRangeStart] = useState(() => defaultRangeStart(new Date()))
  const [rangeEnd, setRangeEnd] = useState(() => defaultRangeEnd(new Date()))
  const [searchQuery, setSearchQuery] = useState('')
  const [filterCategory, setFilterCategory] = useState('')
  const [filterPayment, setFilterPayment] = useState('')
  const [calendarYear, setCalendarYear] = useState(() => month.getFullYear())
  const [monthPickerOpen, setMonthPickerOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profilePanel, setProfilePanel] = useState<'settings' | 'about' | 'feedback'>('settings')
  const [feedbackRating, setFeedbackRating] = useState(0)
  const [feedbackText, setFeedbackText] = useState('')
  const [feedbackSaving, setFeedbackSaving] = useState(false)
  const [feedbackMessage, setFeedbackMessage] = useState('')
  const [profileName, setProfileName] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [profilePassword, setProfilePassword] = useState('')
  const [profilePasswordConfirm, setProfilePasswordConfirm] = useState('')
  const [profilePasswordSaving, setProfilePasswordSaving] = useState(false)
  const monthPickerRef = useRef<HTMLDivElement>(null)
  const profileRef = useRef<HTMLDivElement>(null)
  const inviteProcessedRef = useRef(false)
  const [households, setHouseholds] = useState<HouseholdRecord[]>([])
  const [householdRoles, setHouseholdRoles] = useState<Record<string, HouseholdRole>>({})
  const [householdId, setHouseholdId] = useState<string | null>(() => typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('workspace'))
  const [householdReady, setHouseholdReady] = useState(false)
  const [categories, setCategories] = useState<CategoryRecord[]>([])
  const [budgets, setBudgets] = useState<BudgetRecord[]>([])
  const [recurring, setRecurring] = useState<RecurringRecord[]>([])
  const [members, setMembers] = useState<HouseholdMemberRecord[]>([])
  const [invites, setInvites] = useState<HouseholdInviteRecord[]>([])
  const [incomeRecords, setIncomeRecords] = useState<IncomeRecord[]>([])
  const [billSchedules, setBillSchedules] = useState<BillScheduleRecord[]>([])
  const [expenseActivity, setExpenseActivity] = useState<ExpenseActivityRecord[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [monthlyExpenses, setMonthlyExpenses] = useState<Expense[]>([])
  const [previousYearTotal, setPreviousYearTotal] = useState(0)
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [exportFormat, setExportFormat] = useState<'pdf' | 'png' | 'csv' | 'json'>('pdf')
  const [formError, setFormError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<ExpenseDraft>(() => freshDraftForMonth(month))
  const household = useMemo(() => households.find(item => item.id === householdId) ?? null, [households, householdId])
  const currentRole = householdId ? householdRoles[householdId] ?? null : null
  const hasPendingInvite = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('invite')

  useEffect(() => {
    const savedTheme = document.cookie.split('; ').find(cookie => cookie.startsWith('expense-theme='))?.split('=')[1]
    if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'system') setThemeMode(savedTheme)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const isDark = themeMode === 'dark' || (themeMode === 'system' && systemTheme.matches)
      root.dataset.theme = isDark ? 'dark' : 'light'
      root.style.colorScheme = isDark ? 'dark' : 'light'
    }
    applyTheme()
    systemTheme.addEventListener('change', applyTheme)
    return () => systemTheme.removeEventListener('change', applyTheme)
  }, [themeMode])

  const selectTheme = (mode: ThemeMode) => {
    setThemeMode(mode)
    document.cookie = `expense-theme=${mode}; Path=/; Max-Age=31536000; SameSite=Lax`
  }

  useEffect(() => {
    const client = createClient()
    setSupabase(client)
    const authStatus = new URLSearchParams(window.location.search).get('auth')
    if (authStatus === 'error') setAuthMessage('Sign-in could not be completed. Please try again or use email and password.')
    let active = true
    client.auth.getSession().then(({ data }) => {
      if (active) { setUser(data.session?.user ?? null); setAuthReady(true) }
    }).catch(() => {
      if (active) { setUser(null); setAuthReady(true) }
    })
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    const onPop = () => {
      const params = new URLSearchParams(window.location.search)
      setMonth(parseMonth(params.get('month') ?? ''))
      const scope = params.get('scope')
      if (scope === 'month' || scope === 'year' || scope === 'all' || scope === 'custom') setViewScope(scope)
      setHouseholdId(params.get('workspace'))
    }
    window.addEventListener('popstate', onPop)
    return () => { active = false; listener.subscription.unsubscribe(); window.removeEventListener('popstate', onPop) }
  }, [])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    params.set('month', monthKey(month))
    params.set('scope', viewScope)
    if (householdId) params.set('workspace', householdId)
    else params.delete('workspace')
    window.history.replaceState({}, '', `${window.location.pathname}?${params.toString()}${window.location.hash}`)
  }, [householdId, month, viewScope])

  useEffect(() => {
    setProfileName(String(user?.user_metadata?.display_name ?? ''))
    setOnboardingDismissed(Boolean(user?.user_metadata?.onboarding_complete))
    const preferredMode = user?.user_metadata?.last_payment_mode
    if ((preferredMode === 'Cash' || preferredMode === 'Online') && !draft.title && !draft.amount) {
      setDraft(current => ({ ...current, payment_mode: preferredMode }))
    }
  }, [user])

  useEffect(() => {
    const closePopovers = (event: PointerEvent) => {
      const target = event.target as Node
      if (!monthPickerRef.current?.contains(target)) setMonthPickerOpen(false)
      if (!profileRef.current?.contains(target)) setProfileOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setMonthPickerOpen(false); setProfileOpen(false) }
    }
    document.addEventListener('pointerdown', closePopovers)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closePopovers)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  const loadHouseholds = useCallback(async () => {
    if (!supabase || !user || demoMode) {
      setHouseholdReady(true)
      if (!user || demoMode) { setHouseholds([]); setHouseholdRoles({}); setHouseholdId(null); setCategories([]); setBudgets([]); setRecurring([]); setMembers([]); setInvites([]) }
      return
    }
    setHouseholdReady(false)
    let invitedHouseholdId: string | null = null
    const inviteToken = new URLSearchParams(window.location.search).get('invite')
    if (inviteToken && !inviteProcessedRef.current) {
      inviteProcessedRef.current = true
      const { data, error } = await supabase.rpc('accept_household_invite', { p_token: inviteToken })
      if (error) setNotice('That invite link is invalid, expired, or already used.')
      else if (typeof data === 'string') {
        invitedHouseholdId = data
        setNotice('You joined the shared household')
        const url = new URL(window.location.href)
        url.searchParams.delete('invite')
        window.history.replaceState({}, '', url)
      }
    }
    let { data: membershipData, error: membershipError } = await supabase.from('household_memberships').select('household_id,role,created_at').eq('user_id', user.id).order('created_at', { ascending: true })
    if (!membershipError && (!membershipData || membershipData.length === 0)) {
      const { error: createError } = await supabase.rpc('get_or_create_personal_household')
      if (!createError) ({ data: membershipData, error: membershipError } = await supabase.from('household_memberships').select('household_id,role,created_at').eq('user_id', user.id).order('created_at', { ascending: true }))
    }
    if (membershipError || !membershipData?.length) {
      setHouseholds([])
      setHouseholdId(null)
      setFormError('Your household could not be loaded. Please refresh and try again.')
      setHouseholdReady(true)
      return
    }
    const roleMap: Record<string, HouseholdRole> = {}
    for (const member of membershipData) roleMap[member.household_id] = member.role as HouseholdRole
    const { data: householdData, error: householdError } = await supabase.from('households').select('id,name,owner_id').in('id', membershipData.map(member => member.household_id))
    if (householdError || !householdData?.length) {
      setFormError('Your household could not be loaded. Please refresh and try again.')
      setHouseholdReady(true)
      return
    }
    const availableHouseholds = householdData as HouseholdRecord[]
    setHouseholds(availableHouseholds)
    setHouseholdRoles(roleMap)
    setHouseholdId(current => {
      const preferred = invitedHouseholdId ?? (new URLSearchParams(window.location.search).get('workspace')) ?? current
      return availableHouseholds.some(item => item.id === preferred) ? preferred : availableHouseholds[0].id
    })
    setFormError('')
    setHouseholdReady(true)
  }, [demoMode, supabase, user])

  useEffect(() => { void loadHouseholds() }, [loadHouseholds])

  const loadWorkspaceFeatures = useCallback(async () => {
    if (demoMode || !supabase || !user || !householdId) {
      setCategories(demoMode ? demoCategories : []); setBudgets([]); setRecurring([]); setMembers([]); setInvites([]); setIncomeRecords([]); setBillSchedules([]); setExpenseActivity([])
      return
    }
    const [categoryResult, budgetResult, recurringResult, memberResult, inviteResult, incomeResult, billResult, activityResult] = await Promise.all([
      supabase.from('expense_categories').select('id,household_id,name,color,archived').eq('household_id', householdId).order('name'),
      supabase.from('monthly_budgets').select('id,household_id,category_id,budget_month,amount').eq('household_id', householdId).order('budget_month', { ascending: false }),
      supabase.from('recurring_expenses').select('id,household_id,category_id,title,amount,payment_mode,frequency,next_due,active').eq('household_id', householdId).order('next_due'),
      supabase.from('household_memberships').select('household_id,user_id,role,created_at').eq('household_id', householdId).order('created_at'),
      supabase.from('household_invites').select('id,household_id,role,expires_at,created_at').eq('household_id', householdId).is('accepted_at', null).order('created_at', { ascending: false }),
      supabase.from('household_income').select('id,household_id,created_by,income_date,title,amount,note,created_at').eq('household_id', householdId).order('income_date', { ascending: false }),
      supabase.from('bill_schedules').select('id,household_id,created_by,category_id,title,amount,payment_mode,frequency,next_due,schedule_day,schedule_month,active,created_at').eq('household_id', householdId).order('next_due'),
      supabase.from('household_expense_activity').select('id,actor_id,actor_name,expense_id,event_type,expense_title,amount,expense_date,created_at').eq('household_id', householdId).order('created_at', { ascending: false }).limit(12),
    ])
    setCategories((categoryResult.data ?? []) as CategoryRecord[])
    setBudgets((budgetResult.data ?? []) as BudgetRecord[])
    setRecurring((recurringResult.data ?? []) as RecurringRecord[])
    setMembers((memberResult.data ?? []) as HouseholdMemberRecord[])
    setInvites((inviteResult.data ?? []) as HouseholdInviteRecord[])
    setIncomeRecords((incomeResult.data ?? []) as IncomeRecord[])
    setBillSchedules((billResult.data ?? []) as BillScheduleRecord[])
    setExpenseActivity((activityResult.data ?? []) as ExpenseActivityRecord[])
  }, [demoMode, householdId, supabase, user])

  useEffect(() => { void loadWorkspaceFeatures() }, [loadWorkspaceFeatures])

  const loadExpenses = useCallback(async () => {
    if (demoMode) { const sample = sampleExpensesForMonth(month); setExpenses(sample); setMonthlyExpenses(sample); setLoading(false); return }
    if (!householdReady || !supabase || !user || !householdId) { setExpenses([]); setMonthlyExpenses([]); setLoading(!householdReady); return }
    setLoading(true)
    const year = month.getFullYear()
    const selectedMonth = monthKey(month)
    const monthEnd = new Date(year, month.getMonth() + 1, 0).getDate()
    const start = viewScope === 'month' ? `${selectedMonth}-01` : viewScope === 'year' ? `${year}-01-01` : viewScope === 'all' ? '0001-01-01' : rangeStart
    const end = viewScope === 'month' ? `${selectedMonth}-${String(monthEnd).padStart(2, '0')}` : viewScope === 'year' ? `${year}-12-31` : viewScope === 'all' ? '9999-12-31' : rangeEnd
    if (start > end) { setFormError('Start date must be on or before the end date.'); setExpenses([]); setMonthlyExpenses([]); setLoading(false); return }
    const fetchPeriod = async (from: string, to: string) => {
      const results: Expense[] = []
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from('expenses').select('id,created_at,expense_date,title,amount,payment_mode,user_id,household_id,category_id,recurring_schedule_id,recurring_occurrence_date,receipt_path,receipt_file_name,receipt_content_type,receipt_size').eq('household_id', householdId).gte('expense_date', from).lte('expense_date', to).order('expense_date', { ascending: false }).order('created_at', { ascending: false }).order('id', { ascending: false }).range(offset, offset + 499)
        if (error) throw error
        results.push(...((data ?? []) as Expense[]))
        if (!data || data.length < 500) break
      }
      return results
    }
    try {
      const selectedMonthEnd = new Date(year, month.getMonth() + 1, 0).getDate()
      const [periodExpenses, lastYearExpenses, selectedMonthExpenses] = await Promise.all([
        fetchPeriod(start, end),
        viewScope === 'year' ? fetchPeriod(`${year - 1}-01-01`, `${year - 1}-12-31`) : Promise.resolve([] as Expense[]),
        viewScope === 'month' ? Promise.resolve(null) : fetchPeriod(`${selectedMonth}-01`, `${selectedMonth}-${String(selectedMonthEnd).padStart(2, '0')}`),
      ])
      setExpenses(periodExpenses)
      setMonthlyExpenses(selectedMonthExpenses ?? periodExpenses)
      setPreviousYearTotal(lastYearExpenses.reduce((total, expense) => total + Number(expense.amount), 0))
      setFormError('')
    } catch {
      setFormError('We couldn’t load your expenses. Please try again.')
    } finally { setLoading(false) }
  }, [demoMode, householdId, householdReady, month, rangeEnd, rangeStart, supabase, user, viewScope])

  useEffect(() => { void loadExpenses() }, [loadExpenses])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timer)
  }, [notice])

  const categoryNames = useMemo(() => new Map(categories.map(category => [category.id, category.name])), [categories])
  const visibleExpenses = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase()
    return expenses.filter(expense => {
      const matchesQuery = !query || expense.title.toLocaleLowerCase().includes(query)
      const matchesCategory = !filterCategory || expense.category_id === filterCategory
      const matchesPayment = !filterPayment || expense.payment_mode === filterPayment
      return matchesQuery && matchesCategory && matchesPayment
    })
  }, [expenses, filterCategory, filterPayment, searchQuery])
  const chartExpenses = useMemo(() => expenses.filter(expense => expense.expense_date.slice(0, 7) === monthKey(month)), [expenses, month])
  const totals = useMemo(() => visibleExpenses.reduce((sum, expense) => {
    if (expense.payment_mode === 'Cash') sum.cash += Number(expense.amount)
    else sum.online += Number(expense.amount)
    return sum
  }, { cash: 0, online: 0 }), [visibleExpenses])
  const grandTotal = totals.cash + totals.online
  const reportLabel = viewScope === 'month' ? monthLabel(month) : viewScope === 'year' ? String(month.getFullYear()) : viewScope === 'all' ? 'All time' : `${dayLabel(rangeStart)} – ${dayLabel(rangeEnd)}`
  const today = new Date()
  const currentMonthKey = monthKey(today)
  const firstSelectableMonth = new Date(1900, 0, 1)
  const calendarMonths = Array.from({ length: 12 }, (_, index) => new Date(calendarYear, index, 1))

  const authenticate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setAuthBusy(true)
    setAuthMessage('')
    setAuthMessageSuccess(false)

    try {
      if (authMode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl('/reset-password') })
        if (error) {
          const code = error.code?.toLowerCase() ?? ''
          const detail = error.message.toLowerCase()
          if (code === 'email_address_not_authorized' || detail.includes('email_address_not_authorized')) {
            setAuthMessage('This project’s default mailer can’t send to that address. Configure a custom SMTP provider in the Supabase Auth email settings to deliver reset links to other recipients.')
          } else if (code.includes('rate_limit') || detail.includes('rate limit') || detail.includes('too many requests')) {
            setAuthMessage('Too many reset email requests. Please wait a while before trying again.')
          } else {
            setAuthMessage('We couldn’t send a reset link. Check your email address and try again.')
          }
          setAuthMessageSuccess(false)
        } else {
          setAuthMessage('If an account exists for this email, you’ll receive a reset link. Check your spam folder too; the default mailer may restrict delivery to addresses in the project organization.')
          setAuthMessageSuccess(true)
        }
        return
      }

      const inviteToken = new URLSearchParams(window.location.search).get('invite')
      const nextPath = inviteToken ? `/?invite=${encodeURIComponent(inviteToken)}` : '/'
      const result = authMode === 'signup'
        ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: authRedirectUrl(nextPath) } })
        : await supabase.auth.signInWithPassword({ email, password })
      if (result.error) {
        const message = result.error.message.toLowerCase()
        const code = result.error.code?.toLowerCase() ?? ''
        if (code === 'invalid_credentials' || message.includes('invalid login') || message.includes('invalid credentials')) setAuthMessage('Email or password is incorrect.')
        else if (code === 'email_not_confirmed' || message.includes('email not confirmed')) setAuthMessage('Please confirm your email using the link we sent, then sign in.')
        else if (code === 'weak_password' || message.includes('weak password')) setAuthMessage('Choose a stronger password and try again.')
        else if (code.includes('rate_limit') || message.includes('rate limit') || message.includes('too many requests')) setAuthMessage('Too many attempts. Please wait a little and try again.')
        else setAuthMessage('We couldn’t complete sign-in. Please try again.')
      } else if (authMode === 'signup' && !result.data.session) {
        setAuthMessage('Check your inbox to confirm your email, then sign in.')
      }
    } catch {
      setAuthMessage('We couldn’t complete sign-in. Check your connection and try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  const signInWithGoogle = async () => {
    if (!supabase) return
    setAuthBusy(true)
    setAuthMessage('')
    setAuthMessageSuccess(false)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: authRedirectUrl(new URLSearchParams(window.location.search).get('invite') ? `/?invite=${encodeURIComponent(new URLSearchParams(window.location.search).get('invite')!)}` : '/') },
      })
      if (error) {
        setAuthMessage(error.message.toLowerCase().includes('provider is not enabled')
          ? 'Google sign-in is not enabled for this project yet. Use email and password, or finish Google OAuth setup.'
          : 'Google sign-in could not start. Please try email and password instead.')
      }
    } catch {
      setAuthMessage('Google sign-in could not start. Please check your connection and try email and password instead.')
    } finally {
      setAuthBusy(false)
    }
  }

  const saveExpense = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError('')
    const amount = Number(draft.amount)
    if (!draft.title.trim() || !draft.expense_date || !Number.isFinite(amount) || amount <= 0) { setFormError('Enter a title and a valid amount greater than zero.'); return }
    if (viewScope === 'month' && draft.expense_date.slice(0, 7) !== monthKey(month)) { setFormError('Choose a date within the selected month.'); return }
    if (viewScope === 'custom' && (draft.expense_date < rangeStart || draft.expense_date > rangeEnd)) { setFormError('Choose a date within the selected range.'); return }
    setSaving(true)

    if (demoMode) {
      const entry: Expense = {
        id: editingId ?? window.crypto.randomUUID(), created_at: new Date().toISOString(), expense_date: draft.expense_date,
        title: draft.title.trim().slice(0, 120), amount, payment_mode: draft.payment_mode, user_id: 'demo', household_id: 'demo',
        category_id: draft.category_id || null, recurring_schedule_id: null, recurring_occurrence_date: null,
        receipt_path: null, receipt_file_name: null, receipt_content_type: null, receipt_size: null,
      }
      setExpenses(current => {
        const updated = editingId ? current.map(expense => expense.id === editingId ? entry : expense) : [entry, ...current]
        return updated.sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at))
      })
      setDraft({ ...freshDraftForMonth(month), payment_mode: draft.payment_mode }); setReceiptFile(null); setEditingId(null)
      setNotice(editingId ? 'Expense updated in this demo' : 'Expense added to this demo')
      setSaving(false)
      return
    }

    if (!supabase || !user || !householdId) { setSaving(false); return }
    const payload = { expense_date: draft.expense_date, title: draft.title.trim().slice(0, 120), amount, payment_mode: draft.payment_mode, category_id: draft.category_id || null }
    const result = editingId
      ? await supabase.from('expenses').update(payload).eq('id', editingId).eq('household_id', householdId).select('id').single()
      : await supabase.from('expenses').insert({ ...payload, user_id: user.id, household_id: householdId }).select('id').single()
    if (result.error || !result.data?.id) {
      setFormError('Your expense could not be saved. Please try again.')
      setSaving(false)
      return
    }

    const { data: preferenceData } = await supabase.auth.updateUser({ data: { last_payment_mode: draft.payment_mode } })
    if (preferenceData.user) setUser(preferenceData.user)
    let receiptMessage = ''
    if (receiptFile) {
      const formData = new FormData()
      formData.append('expenseId', result.data.id)
      formData.append('file', receiptFile)
      try {
        const upload = await fetch('/api/receipts', { method: 'POST', body: formData })
        if (!upload.ok) {
          const response = await upload.json().catch(() => null)
          receiptMessage = response?.error ?? 'The expense was saved, but its receipt could not be uploaded.'
        }
      } catch { receiptMessage = 'The expense was saved, but its receipt could not be uploaded.' }
    }
    setDraft({ ...freshDraftForMonth(month), payment_mode: draft.payment_mode }); setReceiptFile(null); setEditingId(null)
    setNotice(receiptMessage || (editingId ? 'Expense updated' : 'Expense added'))
    await Promise.all([loadExpenses(), loadWorkspaceFeatures()])
    setSaving(false)
  }

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !user) return
    const displayName = profileName.trim()
    if (!displayName) { setProfileMessage('Enter a display name.'); return }
    setProfileSaving(true)
    setProfileMessage('')
    try {
      const { data, error } = await supabase.auth.updateUser({ data: { display_name: displayName } })
      if (error) setProfileMessage('Your profile could not be updated. Please try again.')
      else {
        if (data.user) setUser(data.user)
        setProfileMessage('Profile updated.')
      }
    } catch {
      setProfileMessage('Your profile could not be updated. Please try again.')
    } finally {
      setProfileSaving(false)
    }
  }

  const saveProfilePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !user) return
    if (profilePassword.length < 8) { setProfileMessage('Use at least 8 characters for your new password.'); return }
    if (profilePassword !== profilePasswordConfirm) { setProfileMessage('The new passwords do not match.'); return }
    setProfilePasswordSaving(true)
    setProfileMessage('')
    try {
      const { data, error } = await supabase.auth.updateUser({ password: profilePassword })
      if (error) setProfileMessage(error.code === 'weak_password' ? 'Choose a stronger password and try again.' : 'Your password could not be updated. Please try again.')
      else {
        if (data.user) setUser(data.user)
        setProfilePassword('')
        setProfilePasswordConfirm('')
        setProfileMessage('Password updated.')
      }
    } catch {
      setProfileMessage('Your password could not be updated. Please try again.')
    } finally {
      setProfilePasswordSaving(false)
    }
  }

  const submitFeedback = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !user || demoMode) {
      setFeedbackMessage('Sign in to submit feedback.')
      return
    }
    const message = feedbackText.trim()
    if (feedbackRating < 1 || message.length < 3) {
      setFeedbackMessage('Choose a rating and write at least 3 characters.')
      return
    }
    setFeedbackSaving(true)
    setFeedbackMessage('')
    try {
      const { error } = await supabase.from('app_feedback').insert({
        user_id: user.id,
        rating: feedbackRating,
        message,
      })
      if (error) throw error
      setFeedbackText('')
      setFeedbackRating(0)
      setFeedbackMessage('Thanks — your feedback was sent to the app team.')
    } catch {
      setFeedbackMessage('Feedback could not be sent. Please try again.')
    } finally {
      setFeedbackSaving(false)
    }
  }

  const editExpense = (expense: Expense) => {
    setEditingId(expense.id)
    setDraft({ expense_date: expense.expense_date, title: expense.title, amount: String(expense.amount), payment_mode: expense.payment_mode, category_id: expense.category_id ?? '' })
    setReceiptFile(null)
    setFormError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const removeReceipt = async (expenseId: string) => {
    const response = await fetch('/api/receipts', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expenseId }) })
    if (!response.ok) { setFormError('This receipt could not be removed. Please try again.'); return }
    setNotice('Receipt removed')
    await Promise.all([loadExpenses(), loadWorkspaceFeatures()])
  }

  const deleteExpense = async (expense: Expense) => {
    if (!window.confirm(`Delete “${expense.title}” (${rupees(Number(expense.amount))})? This can’t be undone.`)) return
    if (demoMode) {
      setExpenses(current => current.filter(item => item.id !== expense.id))
      setNotice('Expense removed from this demo')
      return
    }
    if (!supabase || !user || !householdId) return
    if (expense.receipt_path) {
      const receiptRemoval = await fetch('/api/receipts', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expenseId: expense.id }) })
      if (!receiptRemoval.ok) { setFormError('Remove the attached receipt before deleting this expense.'); return }
    }
    const { error } = await supabase.from('expenses').delete().eq('id', expense.id).eq('household_id', householdId)
    if (error) setFormError('This expense could not be deleted. Please try again.')
    else { setNotice('Expense deleted'); await Promise.all([loadExpenses(), loadWorkspaceFeatures()]) }
  }

  const selectMonth = (date: Date) => {
    const selectedMonth = new Date(date.getFullYear(), date.getMonth(), 1)
    setMonth(selectedMonth)
    setCalendarYear(selectedMonth.getFullYear())
    setRangeStart(defaultRangeStart(selectedMonth))
    setRangeEnd(defaultRangeEnd(selectedMonth))
    setMonthPickerOpen(false)
    setEditingId(null)
    setReceiptFile(null)
    setDraft(freshDraftForMonth(selectedMonth))
    setFormError('')
  }
  const changeMonth = (offset: number) => selectMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1))
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setNotice('Share link copied') }
    catch { setNotice('Unable to copy link. Copy the address bar URL instead.') }
  }

  const signOut = async () => {
    if (!supabase) return
    setProfileOpen(false)
    try {
      const { error } = await supabase.auth.signOut()
      if (error) setNotice('You could not be signed out. Please try again.')
    } catch {
      setNotice('You could not be signed out. Please try again.')
    }
  }

  const downloadBill = async () => {
    const reportSlug = viewScope === 'month' ? monthKey(month) : viewScope === 'year' ? String(month.getFullYear()) : viewScope === 'all' ? 'all-time' : `${rangeStart}-to-${rangeEnd}`
    const filename = `expense-report-${reportSlug}`
    const downloadText = (content: string, type: string, extension: string) => {
      const url = URL.createObjectURL(new Blob([content], { type }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${filename}.${extension}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    if (exportFormat === 'csv') {
      const csvCell = (value: string | number) => {
        const raw = String(value)
        const safe = /^[\s]*[=+@-]/.test(raw) ? `'${raw}` : raw
        return `"${safe.replaceAll('"', '""')}"`
      }
      const rows = [['Date', 'Description', 'Category', 'Payment mode', 'Amount'], ...visibleExpenses.map(expense => [dayLabel(expense.expense_date), expense.title, categoryNames.get(expense.category_id ?? '') ?? '', expense.payment_mode, String(Number(expense.amount))])]
      downloadText(rows.map(row => row.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'csv')
      return
    }

    if (exportFormat === 'json') {
      downloadText(JSON.stringify({ period: reportLabel, filters: { search: searchQuery, category: filterCategory || null, paymentMode: filterPayment || null }, totals: { cash: totals.cash, online: totals.online, grandTotal }, expenses: visibleExpenses.map(expense => ({ ...expense, category: categoryNames.get(expense.category_id ?? '') ?? null })) }, null, 2), 'application/json;charset=utf-8', 'json')
      return
    }

    if (exportFormat === 'png') {
      const escapeXml = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]!)
      const measureCanvas = document.createElement('canvas')
      const measureContext = measureCanvas.getContext('2d')
      if (!measureContext) { setNotice('The report image could not be generated. Please try again.'); return }
      measureContext.font = '15px Arial'
      const wrapText = (text: string, maxWidth: number) => {
        const lines: string[] = []
        let line = ''
        for (const word of text.split(/\s+/)) {
          const candidate = line ? `${line} ${word}` : word
          if (line && measureContext.measureText(candidate).width > maxWidth) { lines.push(line); line = word }
          else line = candidate
        }
        if (line) lines.push(line)
        return lines.length ? lines : ['']
      }
      const tableTop = 220
      const headerHeight = 40
      let rowTop = tableTop + headerHeight
      const rows = visibleExpenses.map((expense, index) => {
        const descriptionLines = wrapText(`${expense.title} · ${categoryNames.get(expense.category_id ?? '') ?? 'Uncategorized'}`, 270)
        const rowHeight = Math.max(44, descriptionLines.length * 21 + 18)
        const description = descriptionLines.map((line, lineIndex) => `<tspan x="238" dy="${lineIndex === 0 ? 0 : 21}">${escapeXml(line)}</tspan>`).join('')
        const row = `<rect x="40" y="${rowTop}" width="720" height="${rowHeight}" fill="${index % 2 ? '#ffffff' : '#f5f8f5'}"/><text x="55" y="${rowTop + 27}" font-size="14" fill="#344238">${escapeXml(dayLabel(expense.expense_date))}</text><text x="238" y="${rowTop + 22}" font-size="15" fill="#344238">${description}</text><text x="555" y="${rowTop + 27}" font-size="14" fill="#344238">${escapeXml(expense.payment_mode)}</text><text x="745" y="${rowTop + 27}" text-anchor="end" font-size="14" fill="#344238">${escapeXml(rupees(Number(expense.amount)))}</text>`
        rowTop += rowHeight
        return row
      }).join('')
      const totalsTop = Math.max(rowTop + 30, tableTop + 180)
      const height = Math.max(1123, totalsTop + 125)
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}"><rect width="800" height="${height}" fill="#ffffff"/><rect width="800" height="181" fill="#19372d"/><text x="57" y="80" font-size="25" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">EXPENSE REPORT</text><text x="57" y="121" font-size="16" font-family="Arial,sans-serif" fill="#ffffff">${escapeXml(reportLabel)}</text><text x="57" y="151" font-size="14" font-family="Arial,sans-serif" fill="#ffffff">${visibleExpenses.length} ${visibleExpenses.length === 1 ? 'transaction' : 'transactions'}</text><rect x="40" y="${tableTop}" width="720" height="${headerHeight}" fill="#235b45"/><text x="55" y="${tableTop + 26}" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">DATE</text><text x="238" y="${tableTop + 26}" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">DESCRIPTION</text><text x="555" y="${tableTop + 26}" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">MODE</text><text x="745" y="${tableTop + 26}" text-anchor="end" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">AMOUNT</text>${rows}<line x1="57" y1="${totalsTop}" x2="743" y2="${totalsTop}" stroke="#dee5df"/><text x="57" y="${totalsTop + 30}" font-size="14" font-family="Arial,sans-serif" fill="#465249">Cash total</text><text x="743" y="${totalsTop + 30}" text-anchor="end" font-size="14" font-family="Arial,sans-serif" fill="#465249">${escapeXml(rupees(totals.cash))}</text><text x="57" y="${totalsTop + 58}" font-size="14" font-family="Arial,sans-serif" fill="#465249">Online total</text><text x="743" y="${totalsTop + 58}" text-anchor="end" font-size="14" font-family="Arial,sans-serif" fill="#465249">${escapeXml(rupees(totals.online))}</text><text x="57" y="${totalsTop + 94}" font-size="17" font-family="Arial,sans-serif" font-weight="700" fill="#19372d">Grand total</text><text x="743" y="${totalsTop + 94}" text-anchor="end" font-size="17" font-family="Arial,sans-serif" fill="#19372d">${escapeXml(rupees(grandTotal))}</text></svg>`
      const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
      try {
        const image = new Image()
        image.crossOrigin = 'anonymous'
        image.src = svgUrl
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve()
          image.onerror = () => reject(new Error('Could not render report image'))
        })
        const canvas = document.createElement('canvas')
        canvas.width = 1600
        canvas.height = Math.round(1600 * height / 800)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Could not create report image')
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        const png = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'))
        if (!png) throw new Error('Could not encode report image')
        const pngUrl = URL.createObjectURL(png)
        const anchor = document.createElement('a')
        anchor.href = pngUrl
        anchor.download = `${filename}.png`
        anchor.click()
        window.setTimeout(() => URL.revokeObjectURL(pngUrl), 1000)
      } catch {
        setNotice('The report image could not be generated. Please try again.')
      } finally {
        URL.revokeObjectURL(svgUrl)
      }
      return
    }

    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    let currencyFontLoaded = false
    try {
      const response = await fetch('/NotoSans-Variable.ttf')
      if (response.ok) {
        const bytes = new Uint8Array(await response.arrayBuffer())
        let binary = ''
        for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
        doc.addFileToVFS('NotoSans-Variable.ttf', window.btoa(binary))
        doc.addFont('NotoSans-Variable.ttf', 'NotoSans', 'normal')
        currencyFontLoaded = true
      }
    } catch {
      currencyFontLoaded = false
    }
    const currencyFont = currencyFontLoaded ? 'NotoSans' : 'helvetica'
    const pdfRupees = (amount: number) => currencyFontLoaded
      ? rupees(amount)
      : `Rs. ${new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`

    doc.setFillColor(25, 55, 45); doc.rect(0, 0, 210, 48, 'F')
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.text('EXPENSE REPORT', 15, 21)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(reportLabel, 15, 32); doc.text(`${visibleExpenses.length} ${visibleExpenses.length === 1 ? 'transaction' : 'transactions'}`, 15, 40)
    autoTable(doc, { startY: 58, head: [['Date', 'Description', 'Category', 'Mode', 'Amount']], body: visibleExpenses.map(e => [dayLabel(e.expense_date), e.title, categoryNames.get(e.category_id ?? '') ?? '—', e.payment_mode, pdfRupees(Number(e.amount))]), styles: { font: currencyFont, fontSize: 9, cellPadding: 3 }, headStyles: { font: 'helvetica', fillColor: [35, 91, 69] }, alternateRowStyles: { fillColor: [245, 248, 245] }, columnStyles: { 4: { halign: 'right' } }, margin: { left: 15, right: 15 } })
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 68
    doc.setDrawColor(222, 229, 223); doc.line(15, finalY + 7, 195, finalY + 7)
    doc.setTextColor(70, 82, 73); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('Cash total', 15, finalY + 17); doc.setFont(currencyFont, 'normal'); doc.text(pdfRupees(totals.cash), 195, finalY + 17, { align: 'right' })
    doc.setFont('helvetica', 'normal'); doc.text('Online total', 15, finalY + 25); doc.setFont(currencyFont, 'normal'); doc.text(pdfRupees(totals.online), 195, finalY + 25, { align: 'right' })
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(25, 55, 45); doc.text('Grand total', 15, finalY + 37); doc.setFont(currencyFont, 'normal'); doc.text(pdfRupees(grandTotal), 195, finalY + 37, { align: 'right' })
    doc.save(`${filename}.pdf`)
  }

  const toggleFinancialAlerts = async (enabled: boolean) => {
    if (!supabase || !user) {
      setNotice('Sign in to change browser alert preferences.')
      return false
    }
    try {
      if (enabled) {
        if (typeof Notification === 'undefined') {
          setNotice('This browser does not support notifications. In-app budget warnings remain available.')
          return false
        }
        let browserPermission = Notification.permission
        if (browserPermission === 'default') browserPermission = await Notification.requestPermission()
        if (browserPermission !== 'granted') {
          setNotice(browserPermission === 'denied'
            ? 'Browser notifications are blocked. Allow them in your browser settings to enable alerts; in-app budget warnings remain available.'
            : 'Browser notifications were not enabled. In-app budget warnings remain available.')
          return false
        }
      }
      const { data, error } = await supabase.auth.updateUser({ data: { financial_alerts_enabled: enabled } })
      if (error || !data.user) {
        setNotice('Alert preferences could not be saved. Try again.')
        return false
      }
      setUser(data.user)
      setNotice(enabled ? 'Private budget and bill browser alerts are on.' : 'Private budget and bill browser alerts are off.')
      return true
    } catch {
      setNotice('Alert preferences could not be saved. Try again.')
      return false
    }
  }

  const finishOnboarding = async () => {
    if (demoMode) { setOnboardingDismissed(true); return }
    if (!supabase || !user) return
    const { data, error } = await supabase.auth.updateUser({ data: { onboarding_complete: true } })
    if (error || !data.user) { setNotice('Setup checklist could not be saved.'); return }
    setUser(data.user)
    setOnboardingDismissed(true)
  }

  if (!authReady || (user && !demoMode && !householdReady)) return <main className="auth-screen"><div className="auth-card"><div className="brand-mark"><SharedLedgerMark size={26} /></div><div className="loading-line" /><div className="loading-line short" /></div></main>

  if (!user && !demoMode) return <main className="auth-screen"><div className="auth-card"><div className="brand-mark"><SharedLedgerMark size={26} /></div><p className="eyebrow">YOUR MONEY, IN FOCUS</p><h1>Monthly Expense Tracker</h1><p className="auth-copy">{authMode === 'forgot' ? 'Enter your email and we’ll send a secure link to reset your password.' : hasPendingInvite ? 'Sign in or create an account to join the household that invited you.' : <>A clear, shared view of everyday spending—without connecting your bank account. <a href="/privacy">Data &amp; privacy</a></>}</p>{!hasPendingInvite && authMode !== 'forgot' && <button type="button" className="demo-entry-button" onClick={() => { setDemoMode(true); setOnboardingDismissed(false) }}>Explore the interactive demo</button>}{authMode !== 'forgot' && <><button className="google-button" type="button" onClick={() => void signInWithGoogle()} disabled={authBusy}><img src="https://thesvg.org/icons/google/default.svg" width="20" height="20" alt="" aria-hidden="true" />Continue with Google</button><div className="auth-divider"><span>or continue with email</span></div></>}<form className="auth-form" onSubmit={authenticate}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>{authMode !== 'forgot' && <label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" /><button type="button" className="password-visibility" onClick={() => setShowPassword(visible => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button></span></label>}{authMode === 'signin' && <button type="button" className="forgot-link" onClick={() => { setAuthMode('forgot'); setAuthMessage('') }}>Forgot password?</button>}{authMessage && <p className={authMessageSuccess ? 'auth-success' : 'form-error'} role={authMessageSuccess ? 'status' : 'alert'}>{authMessage}</p>}<button className="primary-button full-button" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'forgot' ? 'Send reset link' : authMode === 'signin' ? 'Sign in' : 'Create account'}</button></form><p className="auth-switch">{authMode === 'forgot' ? <button type="button" onClick={() => { setAuthMode('signin'); setAuthMessage('') }}>Back to sign in</button> : <>{authMode === 'signin' ? 'New to the tracker?' : 'Already have an account?'} <button type="button" onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); setAuthMessage('') }}>{authMode === 'signin' ? 'Create an account' : 'Sign in'}</button></>}</p><p className="privacy-note">Household data is available to members according to their role.</p></div></main>

  return <main className={demoMode ? 'tracker-shell demo-mode' : 'tracker-shell'} data-active-tab={activeTab}>
    <header className="topbar">
      <a className="brand" href="#top" aria-label="Monthly Expense Tracker home"><span className="brand-mark"><SharedLedgerMark size={24} /></span><span>Monthly Expense Tracker</span></a>
      <div className="topbar-actions">
        <div className="month-picker" ref={monthPickerRef}>
          <button type="button" className="month-arrow" aria-label="Previous month" onClick={() => changeMonth(-1)} disabled={monthKey(month) <= monthKey(firstSelectableMonth)}><ArrowLeft size={16} /></button>
          <button type="button" className="month-select-button" aria-label={`Choose month, currently ${monthLabel(month)}`} aria-expanded={monthPickerOpen} aria-controls="month-options" onClick={() => { setCalendarYear(month.getFullYear()); setMonthPickerOpen(open => !open) }}><CalendarDays size={15} /><span>{monthLabel(month)}</span><ChevronDown size={14} /></button>
          <button type="button" className="month-arrow" aria-label="Next month" onClick={() => changeMonth(1)} disabled={monthKey(month) >= currentMonthKey}><ArrowRight size={16} /></button>
          {monthPickerOpen && <div className="month-popover" id="month-options" role="group" aria-label="Choose a month">
            <div className="month-popover-heading"><button type="button" className="year-arrow" aria-label="Previous year" disabled={calendarYear <= firstSelectableMonth.getFullYear()} onClick={() => setCalendarYear(year => year - 1)}><ArrowLeft size={15} /></button><strong>{calendarYear}</strong><button type="button" className="year-arrow" aria-label="Next year" disabled={calendarYear >= today.getFullYear()} onClick={() => setCalendarYear(year => year + 1)}><ArrowRight size={15} /></button></div>
            <div className="month-grid">{calendarMonths.map(option => {
              const optionKey = monthKey(option)
              const disabled = optionKey < monthKey(firstSelectableMonth) || optionKey > currentMonthKey
              return <button key={optionKey} type="button" className={optionKey === monthKey(month) ? 'month-option selected' : 'month-option'} aria-pressed={optionKey === monthKey(month)} disabled={disabled} onClick={() => selectMonth(option)}>{new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(option)}</button>
            })}</div>
          </div>}
        </div>
        <button type="button" className="share-button" onClick={copyLink}><Copy size={15} /><span>Copy Share Link</span></button>
        {!demoMode && <button type="button" className="share-button topbar-signout" onClick={() => void signOut()} aria-label="Sign out and return to sign in" title="Sign out"><LogOut size={15} /><span className="signout-label">Sign out</span></button>}
        <div className="profile-wrap" ref={profileRef}>
          <button type="button" className="profile-button" aria-label={profileOpen ? 'Close profile settings' : 'Open profile settings'} aria-expanded={profileOpen} aria-controls="profile-menu" onClick={() => setProfileOpen(open => !open)}><UserRound size={17} /></button>
          {profileOpen && <section className="profile-menu" id="profile-menu" aria-label="Profile settings">
            <div className="profile-theme-row"><span>Color theme</span><div className="theme-switcher" role="group" aria-label="Color theme">
              <button type="button" className="theme-option" aria-label="Light theme" title="Light" aria-pressed={themeMode === 'light'} onClick={() => selectTheme('light')}><Sun size={15} aria-hidden="true" /></button>
              <button type="button" className="theme-option" aria-label="System theme" title="System" aria-pressed={themeMode === 'system'} onClick={() => selectTheme('system')}><Monitor size={15} aria-hidden="true" /></button>
              <button type="button" className="theme-option" aria-label="Dark theme" title="Dark" aria-pressed={themeMode === 'dark'} onClick={() => selectTheme('dark')}><Moon size={15} aria-hidden="true" /></button>
            </div></div>
            <nav className="profile-section-nav" aria-label="Profile sections">
              <button type="button" aria-current={profilePanel === 'settings' ? 'page' : undefined} onClick={() => setProfilePanel('settings')}><UserRound size={14} /> Profile</button>
              <button type="button" aria-current={profilePanel === 'about' ? 'page' : undefined} onClick={() => setProfilePanel('about')}><Info size={14} /> About</button>
              <button type="button" aria-current={profilePanel === 'feedback' ? 'page' : undefined} onClick={() => setProfilePanel('feedback')}><MessageSquare size={14} /> Feedback</button>
            </nav>
            {profilePanel === 'about' ? <section className="profile-about" aria-labelledby="profile-about-title">
              <p className="eyebrow">ABOUT THE APP</p>
              <h2 id="profile-about-title">Monthly Expense Tracker</h2>
              <p>Purpose: make everyday spending easier to understand, organize, and plan across months.</p>
              <p>What makes it useful: track expenses without connecting a bank, share a household view, and keep budgets and recurring bills in one place.</p>
              <p>Created with guidance from the project owner and built with Vercel v0.</p>
              <p>App-specific rights belong to the project owner. Third-party software, names, and marks remain with their respective owners.</p>
            </section> : profilePanel === 'feedback' ? <section className="profile-feedback" aria-labelledby="profile-feedback-title">
              <p className="eyebrow">YOUR EXPERIENCE</p>
              <h2 id="profile-feedback-title">How is the app working for you?</h2>
              <p className="profile-help">Rate your experience and share a suggestion. Submissions are stored privately by account. The app-owner inbox is not configured yet, so the owner will not be able to see them until access is set up.</p>
              <form className="profile-form" onSubmit={submitFeedback}>
                <fieldset className="feedback-rating" disabled={demoMode || feedbackSaving}>
                  <legend>Overall rating</legend>
                  <div role="group" aria-label="Choose a rating from 1 to 5 stars">
                    {[1, 2, 3, 4, 5].map(rating => <button key={rating} type="button" aria-label={`${rating} ${rating === 1 ? 'star' : 'stars'}`} aria-pressed={feedbackRating === rating} onClick={() => setFeedbackRating(rating)}><Star size={20} fill={feedbackRating >= rating ? 'currentColor' : 'none'} aria-hidden="true" /></button>)}
                  </div>
                </fieldset>
                <label>Suggestion or comments<textarea value={feedbackText} onChange={event => setFeedbackText(event.target.value)} maxLength={1000} minLength={3} required placeholder="What worked well? What could be better?" /></label>
                {demoMode && <p className="profile-help">Sign in to send feedback; demo submissions are not saved.</p>}
                <button type="submit" className="primary-button profile-save" disabled={demoMode || feedbackSaving || !feedbackRating}>{feedbackSaving ? 'Sending…' : 'Send feedback'}</button>
                {feedbackMessage && <p className={feedbackMessage.startsWith('Thanks') ? 'profile-message success' : 'profile-message'} role="status">{feedbackMessage}</p>}
              </form>
            </section> : demoMode ? <><p className="eyebrow">PREVIEW PROFILE</p><strong>Guest preview</strong><p className="profile-help">Demo changes stay in memory and are cleared when you leave.</p><button type="button" className="profile-signout" onClick={() => { setDemoMode(false); setProfileOpen(false) }}><LogOut size={15} /> Exit demo</button></> : <>
              <div className="profile-identity"><p className="eyebrow">ACCOUNT</p><span>{user?.email}</span></div>
              <form className="profile-form" onSubmit={saveProfile}><label>Display name<input type="text" autoComplete="name" maxLength={60} required value={profileName} onChange={event => setProfileName(event.target.value)} placeholder="Your name" /></label><button type="submit" className="primary-button profile-save" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'}</button></form>
              <form className="profile-form profile-password-form" onSubmit={saveProfilePassword}><label>New password<input type="password" autoComplete="new-password" minLength={8} required value={profilePassword} onChange={event => setProfilePassword(event.target.value)} /></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={profilePasswordConfirm} onChange={event => setProfilePasswordConfirm(event.target.value)} /></label><button type="submit" className="secondary-action profile-save" disabled={profilePasswordSaving}>{profilePasswordSaving ? 'Updating…' : 'Change password'}</button></form>
              {profileMessage && <p className={profileMessage === 'Profile updated.' || profileMessage === 'Password updated.' ? 'profile-message success' : 'profile-message'} role="status">{profileMessage}</p>}
              <a className="profile-signout delete-account-link" href="/account/delete">Delete account and data</a>
              <button type="button" className="profile-signout" onClick={() => void signOut()}><LogOut size={15} /> Sign out</button>
            </>}
          </section>}
        </div>
      </div>
    </header>

    <section className="welcome-row" id="top" data-dashboard-section="home"><div><p className="eyebrow">{demoMode ? 'INTERACTIVE SAMPLE' : 'YOUR MONTHLY OVERVIEW'}</p><h1>Good spending starts with <span>clarity.</span></h1><p className="welcome-subtitle">{demoMode ? 'Try adding and editing expenses. Demo changes are not saved.' : 'Every little expense, thoughtfully accounted for.'}</p></div><div className="month-chip"><CalendarDays size={15} />{monthLabel(month)}</div></section>

    {!onboardingDismissed && (demoMode || user) && <section className="onboarding-guide" aria-labelledby="onboarding-title" data-dashboard-section="home"><div className="onboarding-heading"><div><p className="eyebrow">GETTING STARTED</p><h2 id="onboarding-title">Make it yours, one step at a time.</h2></div><button type="button" className="text-action" onClick={() => void finishOnboarding()}>Done for now</button></div><ol><li className={expenses.length ? 'complete' : ''}><span>{expenses.length ? '✓' : '1'}</span><a href="#expense-entry">Add your first expense</a></li><li className={budgets.some(item => item.budget_month.slice(0, 7) === monthKey(month)) ? 'complete' : ''}><span>{budgets.some(item => item.budget_month.slice(0, 7) === monthKey(month)) ? '✓' : '2'}</span><a href="#budget-panel" onClick={() => document.getElementById('budget-panel')?.setAttribute('open', '')}>Set a monthly budget</a></li><li className={members.length > 1 ? 'complete' : ''}><span>{members.length > 1 ? '✓' : '3'}</span><a href="#household-panel" onClick={() => document.getElementById('household-panel')?.setAttribute('open', '')}>Invite someone you share expenses with</a></li></ol><p>Start small; you can add the rest whenever you&apos;re ready.</p></section>}

    {!demoMode && <section className="workspace-bar" aria-label="Current household" data-dashboard-section="home"><label>Workspace<select value={householdId ?? ''} onChange={event => setHouseholdId(event.target.value)} aria-label="Select household">{households.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><span className="role-badge">{currentRole ?? 'Loading'}</span><button type="button" className="workspace-import-link" onClick={() => { setActiveTab('manage'); window.setTimeout(() => document.getElementById('import-expenses')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }}>Import expenses</button></section>}

    <section className="report-controls" aria-label="Expense search and date filters" data-dashboard-section="activity"><div className="report-period-row"><label>Period<select value={viewScope} onChange={event => { const next = event.target.value as ViewScope; setViewScope(next); if (next === 'custom' && rangeStart > rangeEnd) { setRangeStart(defaultRangeStart(month)); setRangeEnd(defaultRangeEnd(month)) } }}><option value="month">Selected month</option><option value="year">Full year</option><option value="all">All time</option><option value="custom">Custom dates</option></select></label>{viewScope === 'year' && <label>Year<select value={month.getFullYear()} onChange={event => selectMonth(new Date(Number(event.target.value), month.getMonth(), 1))}>{Array.from({ length: today.getFullYear() - 1899 }, (_, index) => today.getFullYear() - index).map(year => <option key={year} value={year}>{year}</option>)}</select></label>}{viewScope === 'custom' && <><label>From<input type="date" value={rangeStart} onChange={event => setRangeStart(event.target.value)} /></label><label>To<input type="date" value={rangeEnd} onChange={event => setRangeEnd(event.target.value)} /></label></>}</div><div className="activity-filter-row"><label className="search-filter"><Search size={15} aria-hidden="true" /><span className="sr-only">Search expenses</span><input type="search" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Search expenses" /></label><label><span className="sr-only">Filter by category</span><select value={filterCategory} onChange={event => setFilterCategory(event.target.value)}><option value="">All categories</option>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label><span className="sr-only">Filter by payment method</span><select value={filterPayment} onChange={event => setFilterPayment(event.target.value)}><option value="">All payment types</option><option value="Cash">Cash</option><option value="Online">Online</option></select></label></div><p className="filter-result-count" role="status">Showing {visibleExpenses.length} of {expenses.length} expenses · {reportLabel}</p></section>

    {currentRole === 'viewer' && !demoMode && <p className="viewer-notice" role="note" data-dashboard-section="home">You have view-only access to this household.</p>}{(demoMode || currentRole !== 'viewer') && <section className="form-card" id="expense-entry" data-dashboard-section="home"><div className="section-heading"><div><span className="section-icon"><Plus size={17} /></span><div><h2>{editingId ? 'Edit expense' : 'Add an expense'}</h2><p>{editingId ? 'Make your changes below' : 'Add the amount and a short note; your last payment method is remembered.'}</p></div></div>{!editingId && <button type="button" className="quick-capture-button" onClick={() => document.getElementById('expense-title')?.focus()}>Quick add</button>}{editingId && <button className="cancel-edit" onClick={() => { setEditingId(null); setDraft(freshDraft()); setReceiptFile(null); setFormError('') }}><X size={15} /> Cancel</button>}</div><form className="expense-form" onSubmit={saveExpense}><label className="field date-field">Date<input type="date" required value={draft.expense_date} onChange={e => setDraft({ ...draft, expense_date: e.target.value })} /></label><label className="field title-field">What was it for?<input id="expense-title" type="text" required maxLength={120} placeholder="e.g., Groceries, Fuel, Electricity Bill" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label><label className="field category-field">Category<select value={draft.category_id} onChange={e => setDraft({ ...draft, category_id: e.target.value })}><option value="">Uncategorized</option>{categories.filter(category => !category.archived).map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="field amount-field">Amount<input type="number" min="0.01" step="0.01" required placeholder="0.00" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value })} /><span className="currency-prefix">₹</span></label><fieldset className="field mode-field"><legend>Paid with</legend><div className="mode-toggle"><button type="button" aria-pressed={draft.payment_mode === 'Cash'} className={draft.payment_mode === 'Cash' ? 'mode-option active cash-active' : 'mode-option'} onClick={() => setDraft({ ...draft, payment_mode: 'Cash' })}><Wallet size={15} />Cash</button><button type="button" aria-pressed={draft.payment_mode === 'Online'} className={draft.payment_mode === 'Online' ? 'mode-option active online-active' : 'mode-option'} onClick={() => setDraft({ ...draft, payment_mode: 'Online' })}><CreditCard size={15} />Online</button></div></fieldset><label className="field receipt-field">Receipt photo or PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" disabled={saving || demoMode} onChange={event => { const file = event.target.files?.[0] ?? null; if (file && file.size > 3 * 1024 * 1024) { setReceiptFile(null); setFormError('Receipt files must be 3 MB or smaller.'); event.target.value = ''; return }; setFormError(''); setReceiptFile(file) }} /><small>Take a photo on mobile or choose a file · up to 3 MB</small></label>{receiptFile && <div className="receipt-selected"><FileText size={15} /><span>{receiptFile.name}</span><button type="button" onClick={() => setReceiptFile(null)} aria-label="Remove selected receipt"><X size={14} /></button></div>}{editingId && !demoMode && expenses.find(item => item.id === editingId)?.receipt_path && <div className="receipt-existing"><a href={`/api/receipts?expenseId=${encodeURIComponent(editingId)}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> View saved receipt</a><button type="button" className="text-action danger-action" onClick={() => void removeReceipt(editingId)}>Remove receipt</button></div>}<button className="primary-button submit-button" disabled={saving}>{saving ? 'Saving…' : editingId ? <><Check size={16} /> Update Expense</> : <><Plus size={17} /> Add Expense</>}</button></form>{formError && <p className="form-error" role="alert">{formError}</p>}</section>}

        <div data-dashboard-section="insights"><ExpenseTrendChart expenses={chartExpenses} month={month} />
    {!demoMode && household && currentRole && <ExpenseInsightCoach householdId={household.id} />}</div>
    <div data-dashboard-section="manage">{(demoMode || (household && currentRole)) && <div id="import-expenses"><ExpenseImportPanel supabase={supabase} householdId={household?.id ?? null} userId={user?.id ?? null} role={demoMode ? null : currentRole} categories={categories} expenses={expenses.map(expense => ({ id: expense.id, expense_date: expense.expense_date, title: expense.title, amount: expense.amount }))} demoMode={demoMode} onReload={async () => { await Promise.all([loadExpenses(), loadWorkspaceFeatures()]) }} onNotice={setNotice} /></div>}
    {(demoMode || (household && currentRole)) && <ExpenseFeaturePanels supabase={supabase} userId={user?.id ?? null} household={household} role={demoMode ? null : currentRole} categories={categories} budgets={budgets} recurring={recurring} members={members} invites={invites} expenses={monthlyExpenses} month={month} demoMode={demoMode} financialAlertsEnabled={Boolean(user?.user_metadata?.financial_alerts_enabled)} onFinancialAlertsToggle={toggleFinancialAlerts} onReload={async () => { await Promise.all([loadExpenses(), loadWorkspaceFeatures()]) }} onNotice={setNotice} onSelectHousehold={createdHousehold => { setHouseholds(current => [...current.filter(item => item.id !== createdHousehold.id), createdHousehold]); setHouseholdRoles(current => ({ ...current, [createdHousehold.id]: 'owner' })); setHouseholdId(createdHousehold.id) }} />}
    {(demoMode || (household && currentRole)) && <ExpenseCashflowPanel supabase={supabase} userId={user?.id ?? null} householdId={household?.id ?? null} role={demoMode ? null : currentRole} categories={categories} incomes={incomeRecords} bills={billSchedules} expenses={monthlyExpenses} month={month} demoMode={demoMode} financialAlertsEnabled={Boolean(user?.user_metadata?.financial_alerts_enabled)} onReload={async () => { await Promise.all([loadExpenses(), loadWorkspaceFeatures()]) }} onNotice={setNotice} />}
    {(demoMode || (household && currentRole)) && <ExpenseActivityPanel events={expenseActivity} userId={user?.id ?? null} />}</div>

    {viewScope === 'year' && <div data-dashboard-section="insights"><ExpenseAnnualSummary year={month.getFullYear()} expenses={expenses} categories={categories} previousYearTotal={previousYearTotal} /></div>}

    <section className="list-section" data-dashboard-section="activity"><div className="list-heading"><div><p className="eyebrow">YOUR ACTIVITY</p><h2>Expenses <span className="count-pill">{visibleExpenses.length}</span></h2></div><p className="sort-note"><ArrowDownToLine size={14} /> Newest first</p></div><div className="expense-list">{loading ? <div className="skeleton-list" aria-label="Loading expenses"><div /><div /><div /></div> : visibleExpenses.length === 0 ? <div className="empty-state"><span className="empty-icon"><Sparkles size={22} /></span><h3>{expenses.length === 0 ? 'A fresh month, a clean slate' : 'No matching expenses'}</h3><p>{expenses.length === 0 ? 'No expenses here yet. Add your first one above and your monthly picture will start to take shape.' : 'Try a different search term or remove one of the filters.'}</p></div> : visibleExpenses.map(expense => <article className="expense-row" key={expense.id}><div className="date-tile"><span>{new Intl.DateTimeFormat('en-IN', { day: '2-digit' }).format(new Date(`${expense.expense_date}T00:00:00`))}</span><small>{new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(new Date(`${expense.expense_date}T00:00:00`))}</small></div><div className="expense-description"><h3>{expense.title}</h3><div className="expense-meta"><span>{dayLabel(expense.expense_date)}</span>{expense.category_id && categoryNames.get(expense.category_id) && <span className="expense-category-label">{categoryNames.get(expense.category_id)}</span>}<span className={`payment-badge ${expense.payment_mode === 'Cash' ? 'cash-badge' : 'online-badge'}`}><span />{expense.payment_mode}</span></div></div><strong className="expense-amount">{rupees(Number(expense.amount))}</strong><div className="row-actions">{expense.receipt_path && <a className="icon-button receipt-link" href={`/api/receipts?expenseId=${encodeURIComponent(expense.id)}`} target="_blank" rel="noreferrer" aria-label={`Open receipt for ${expense.title}`}><FileText size={15} /></a>}{(demoMode || currentRole !== 'viewer') && <><button className="icon-button" onClick={() => editExpense(expense)} aria-label={`Edit ${expense.title}`}><Edit2 size={16} /></button><button className="icon-button delete-button" onClick={() => void deleteExpense(expense)} aria-label={`Delete ${expense.title}`}><Trash2 size={16} /></button></>}</div></article>)}</div></section>

    <section className="summary-card" data-dashboard-section="insights"><div className="summary-top"><div><p className="eyebrow">A LITTLE PERSPECTIVE</p><h2>{viewScope === 'year' ? 'Your year, summed up.' : 'Your spending, summed up.'}</h2><p className="summary-month">{reportLabel} · {visibleExpenses.length} {visibleExpenses.length === 1 ? 'expense' : 'expenses'}</p></div><span className="summary-symbol"><CircleDollarSign size={26} /></span></div><div className="metrics-grid"><div className="metric-box cash-metric"><span className="metric-label"><span className="metric-dot" />Cash spent</span><strong>{rupees(totals.cash)}</strong><small>Paid in person</small></div><div className="metric-box online-metric"><span className="metric-label"><span className="metric-dot" />Online spent</span><strong>{rupees(totals.online)}</strong><small>Card, UPI & transfers</small></div><div className="metric-box total-metric"><span className="metric-label">Grand total</span><strong>{rupees(grandTotal)}</strong><small>{reportLabel}</small></div></div><div className="export-controls"><label className="export-format-label" htmlFor="export-format">Format<select id="export-format" value={exportFormat} onChange={event => setExportFormat(event.target.value as typeof exportFormat)}><option value="pdf">PDF document</option><option value="png">Image (PNG)</option><option value="csv">Spreadsheet (CSV)</option><option value="json">Data (JSON)</option></select></label><button className="download-button" onClick={() => void downloadBill()} disabled={loading}><ArrowDownToLine size={17} /> Download <span>{exportFormat.toUpperCase()}</span></button></div></section>

    <nav className="bottom-tab-bar" aria-label="Main sections">
      {([{ id: 'home', label: 'Home', Icon: House }, { id: 'activity', label: 'Activity', Icon: List }, { id: 'insights', label: 'Insights', Icon: ChartNoAxesCombined }, { id: 'manage', label: 'Manage', Icon: SlidersHorizontal }] as const).map(({ id, label, Icon }) => <button key={id} type="button" className="bottom-tab" aria-current={activeTab === id ? 'page' : undefined} aria-label={label} onClick={() => { setActiveTab(id); window.scrollTo({ top: 0, behavior: 'smooth' }) }}><Icon size={19} aria-hidden="true" /><span>{label}</span></button>)}
    </nav>
    <footer className="page-footer"><span>Made for mindful money moments.</span><span className="footer-links"><a href="/privacy">Data &amp; privacy</a><span><span className="footer-dot" />{demoMode ? 'Demo data only' : 'Synced securely'}</span></span></footer>
    {notice && <div className="toast" role="status"><Check size={16} />{notice}</div>}
  </main>
}
