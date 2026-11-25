'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ExpenseTrendChart } from '@/components/expense-trend-chart'
import type { User } from '@supabase/supabase-js'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, CalendarDays, Check, ChevronDown,
  CircleDollarSign, Copy, CreditCard, Edit2, Eye, EyeOff, LogOut, Plus, ReceiptText,
  Sparkles, Trash2, UserRound, Wallet, X,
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
const freshDraftForMonth = (date: Date): ExpenseDraft => {
  const draft = freshDraft()
  return { ...draft, expense_date: monthKey(date) === monthKey(new Date()) ? draft.expense_date : `${monthKey(date)}-01` }
}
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
  const [calendarYear, setCalendarYear] = useState(() => month.getFullYear())
  const [monthPickerOpen, setMonthPickerOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [profileName, setProfileName] = useState('')
  const [profileMessage, setProfileMessage] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const monthPickerRef = useRef<HTMLDivElement>(null)
  const profileRef = useRef<HTMLDivElement>(null)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [exportFormat, setExportFormat] = useState<'pdf' | 'png' | 'csv' | 'json'>('pdf')
  const [formError, setFormError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<ExpenseDraft>(() => freshDraftForMonth(month))

  useEffect(() => {
    const client = createClient()
    setSupabase(client)
    let active = true
    client.auth.getSession().then(({ data }) => {
      if (active) { setUser(data.session?.user ?? null); setAuthReady(true) }
    }).catch(() => {
      if (active) { setUser(null); setAuthReady(true) }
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

  useEffect(() => {
    setProfileName(String(user?.user_metadata?.display_name ?? ''))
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
  const today = new Date()
  const currentMonthKey = monthKey(today)
  const firstSelectableMonth = new Date(today.getFullYear(), today.getMonth() - 35, 1)
  const calendarMonths = Array.from({ length: 12 }, (_, index) => new Date(calendarYear, index, 1))

  const authenticate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setAuthBusy(true)
    setAuthMessage('')
    setAuthMessageSuccess(false)

    try {
      if (authMode === 'forgot') {
        const redirectTo = new URL(process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback`)
        redirectTo.searchParams.set('next', '/reset-password')
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirectTo.toString() })
        setAuthMessage(error ? 'We couldn’t process that request right now. Please try again.' : 'If an account exists for this email, you’ll receive a password reset link.')
        setAuthMessageSuccess(!error)
        return
      }

      const result = authMode === 'signup'
        ? await supabase.auth.signUp({ email, password, options: { emailRedirectTo: process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback` } })
        : await supabase.auth.signInWithPassword({ email, password })
      if (result.error) {
        const message = result.error.message.toLowerCase()
        if (message.includes('invalid login')) setAuthMessage('Email or password is incorrect.')
        else if (message.includes('email not confirmed')) setAuthMessage('Please confirm your email using the link we sent, then sign in.')
        else if (message.includes('weak password')) setAuthMessage('Choose a stronger password and try again.')
        else if (message.includes('rate limit') || message.includes('too many requests')) setAuthMessage('Too many attempts. Please wait a little and try again.')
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
        options: { redirectTo: process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback` },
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
    if (draft.expense_date.slice(0, 7) !== monthKey(month)) { setFormError('Choose a date within the selected month.'); return }
    setSaving(true)

    if (demoMode) {
      const entry: Expense = {
        id: editingId ?? window.crypto.randomUUID(),
        created_at: new Date().toISOString(),
        expense_date: draft.expense_date,
        title: draft.title.trim().slice(0, 120),
        amount,
        payment_mode: draft.payment_mode,
        user_id: 'demo',
      }
      setExpenses(current => {
        const updated = editingId ? current.map(expense => expense.id === editingId ? entry : expense) : [entry, ...current]
        return updated.sort((a, b) => b.expense_date.localeCompare(a.expense_date) || b.created_at.localeCompare(a.created_at))
      })
      setDraft(freshDraftForMonth(month))
      setEditingId(null)
      setNotice(editingId ? 'Expense updated in this demo' : 'Expense added to this demo')
      setSaving(false)
      return
    }

    if (!supabase || !user) { setSaving(false); return }
    const payload = { expense_date: draft.expense_date, title: draft.title.trim().slice(0, 120), amount, payment_mode: draft.payment_mode, user_id: user.id }
    const result = editingId
      ? await supabase.from('expenses').update(payload).eq('id', editingId).eq('user_id', user.id)
      : await supabase.from('expenses').insert(payload)
    if (result.error) setFormError('Your expense could not be saved. Please try again.')
    else { setDraft(freshDraftForMonth(month)); setEditingId(null); setNotice(editingId ? 'Expense updated' : 'Expense added'); await loadExpenses() }
    setSaving(false)
  }

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !user) return
    const displayName = profileName.trim()
    if (!displayName) { setProfileMessage('Enter a display name.'); return }
    setProfileSaving(true)
    setProfileMessage('')
    const { data, error } = await supabase.auth.updateUser({ data: { display_name: displayName } })
    if (error) setProfileMessage('Your profile could not be updated. Please try again.')
    else {
      if (data.user) setUser(data.user)
      setProfileMessage('Profile updated.')
    }
    setProfileSaving(false)
  }

  const editExpense = (expense: Expense) => {
    setEditingId(expense.id)
    setDraft({ expense_date: expense.expense_date, title: expense.title, amount: String(expense.amount), payment_mode: expense.payment_mode })
    setFormError('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const deleteExpense = async (expense: Expense) => {
    if (!window.confirm(`Delete “${expense.title}” (${rupees(Number(expense.amount))})? This can’t be undone.`)) return
    if (demoMode) {
      setExpenses(current => current.filter(item => item.id !== expense.id))
      setNotice('Expense removed from this demo')
      return
    }
    if (!supabase || !user) return
    const { error } = await supabase.from('expenses').delete().eq('id', expense.id).eq('user_id', user.id)
    if (error) setFormError('This expense could not be deleted. Please try again.')
    else { setNotice('Expense deleted'); await loadExpenses() }
  }

  const selectMonth = (date: Date) => {
    const selectedMonth = new Date(date.getFullYear(), date.getMonth(), 1)
    setMonth(selectedMonth)
    setCalendarYear(selectedMonth.getFullYear())
    setMonthPickerOpen(false)
    setEditingId(null)
    setDraft(freshDraftForMonth(selectedMonth))
    setFormError('')
  }
  const changeMonth = (offset: number) => selectMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1))
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(window.location.href); setNotice('Share link copied') }
    catch { setNotice('Unable to copy link. Copy the address bar URL instead.') }
  }

  const downloadBill = async () => {
    const filename = `monthly-expense-report-${monthKey(month)}`
    const downloadText = (content: string, type: string, extension: string) => {
      const url = URL.createObjectURL(new Blob([content], { type }))
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${filename}.${extension}`
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    if (exportFormat === 'csv') {
      const csvCell = (value: string | number) => `"${String(value).replaceAll('"', '""')}"`
      const rows = [['Date', 'Description', 'Payment mode', 'Amount'], ...expenses.map(expense => [dayLabel(expense.expense_date), expense.title, expense.payment_mode, String(Number(expense.amount))])]
      downloadText(rows.map(row => row.map(csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'csv')
      return
    }

    if (exportFormat === 'json') {
      downloadText(JSON.stringify({ month: monthKey(month), totals: { cash: totals.cash, online: totals.online, grandTotal }, expenses }, null, 2), 'application/json;charset=utf-8', 'json')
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
      const rows = expenses.map((expense, index) => {
        const descriptionLines = wrapText(expense.title, 270)
        const rowHeight = Math.max(44, descriptionLines.length * 21 + 18)
        const description = descriptionLines.map((line, lineIndex) => `<tspan x="238" dy="${lineIndex === 0 ? 0 : 21}">${escapeXml(line)}</tspan>`).join('')
        const row = `<rect x="40" y="${rowTop}" width="720" height="${rowHeight}" fill="${index % 2 ? '#ffffff' : '#f5f8f5'}"/><text x="55" y="${rowTop + 27}" font-size="14" fill="#344238">${escapeXml(dayLabel(expense.expense_date))}</text><text x="238" y="${rowTop + 22}" font-size="15" fill="#344238">${description}</text><text x="555" y="${rowTop + 27}" font-size="14" fill="#344238">${escapeXml(expense.payment_mode)}</text><text x="745" y="${rowTop + 27}" text-anchor="end" font-size="14" fill="#344238">${escapeXml(rupees(Number(expense.amount)))}</text>`
        rowTop += rowHeight
        return row
      }).join('')
      const totalsTop = Math.max(rowTop + 30, tableTop + 180)
      const height = Math.max(1123, totalsTop + 125)
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}"><rect width="800" height="${height}" fill="#ffffff"/><rect width="800" height="181" fill="#19372d"/><text x="57" y="80" font-size="25" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">MONTHLY EXPENSE REPORT</text><text x="57" y="121" font-size="16" font-family="Arial,sans-serif" fill="#ffffff">${escapeXml(monthLabel(month))}</text><text x="57" y="151" font-size="14" font-family="Arial,sans-serif" fill="#ffffff">${expenses.length} ${expenses.length === 1 ? 'transaction' : 'transactions'}</text><rect x="40" y="${tableTop}" width="720" height="${headerHeight}" fill="#235b45"/><text x="55" y="${tableTop + 26}" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">DATE</text><text x="238" y="${tableTop + 26}" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">DESCRIPTION</text><text x="555" y="${tableTop + 26}" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">MODE</text><text x="745" y="${tableTop + 26}" text-anchor="end" font-size="13" font-family="Arial,sans-serif" font-weight="700" fill="#ffffff">AMOUNT</text>${rows}<line x1="57" y1="${totalsTop}" x2="743" y2="${totalsTop}" stroke="#dee5df"/><text x="57" y="${totalsTop + 30}" font-size="14" font-family="Arial,sans-serif" fill="#465249">Cash total</text><text x="743" y="${totalsTop + 30}" text-anchor="end" font-size="14" font-family="Arial,sans-serif" fill="#465249">${escapeXml(rupees(totals.cash))}</text><text x="57" y="${totalsTop + 58}" font-size="14" font-family="Arial,sans-serif" fill="#465249">Online total</text><text x="743" y="${totalsTop + 58}" text-anchor="end" font-size="14" font-family="Arial,sans-serif" fill="#465249">${escapeXml(rupees(totals.online))}</text><text x="57" y="${totalsTop + 94}" font-size="17" font-family="Arial,sans-serif" font-weight="700" fill="#19372d">Grand total</text><text x="743" y="${totalsTop + 94}" text-anchor="end" font-size="17" font-family="Arial,sans-serif" fill="#19372d">${escapeXml(rupees(grandTotal))}</text></svg>`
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
    doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.text('MONTHLY EXPENSE REPORT', 15, 21)
    doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.text(monthLabel(month), 15, 32); doc.text(`${expenses.length} ${expenses.length === 1 ? 'transaction' : 'transactions'}`, 15, 40)
    autoTable(doc, { startY: 58, head: [['Date', 'Description', 'Mode', 'Amount']], body: expenses.map(e => [dayLabel(e.expense_date), e.title, e.payment_mode, pdfRupees(Number(e.amount))]), styles: { font: currencyFont, fontSize: 9, cellPadding: 3 }, headStyles: { font: 'helvetica', fillColor: [35, 91, 69] }, alternateRowStyles: { fillColor: [245, 248, 245] }, columnStyles: { 3: { halign: 'right' } }, margin: { left: 15, right: 15 } })
    const finalY = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 68
    doc.setDrawColor(222, 229, 223); doc.line(15, finalY + 7, 195, finalY + 7)
    doc.setTextColor(70, 82, 73); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.text('Cash total', 15, finalY + 17); doc.setFont(currencyFont, 'normal'); doc.text(pdfRupees(totals.cash), 195, finalY + 17, { align: 'right' })
    doc.setFont('helvetica', 'normal'); doc.text('Online total', 15, finalY + 25); doc.setFont(currencyFont, 'normal'); doc.text(pdfRupees(totals.online), 195, finalY + 25, { align: 'right' })
    doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(25, 55, 45); doc.text('Grand total', 15, finalY + 37); doc.setFont(currencyFont, 'normal'); doc.text(pdfRupees(grandTotal), 195, finalY + 37, { align: 'right' })
    doc.save(`monthly-expense-report-${monthKey(month)}.pdf`)
  }

  if (!authReady) return <main className="auth-screen"><div className="auth-card"><div className="brand-mark"><ReceiptText size={21} /></div><div className="loading-line" /><div className="loading-line short" /></div></main>

  if (!user && !demoMode) return <main className="auth-screen"><div className="auth-card"><div className="brand-mark"><ReceiptText size={21} /></div><p className="eyebrow">YOUR MONEY, IN FOCUS</p><h1>Monthly Expense Tracker</h1><p className="auth-copy">{authMode === 'forgot' ? 'Enter your email and we’ll send a secure link to reset your password.' : 'Sign in to keep your monthly spending organized and private.'}</p>{authMode === 'signin' && <button className="demo-launch" type="button" onClick={() => setDemoMode(true)}>Explore the sample dashboard</button>}{authMode !== 'forgot' && <><button className="google-button" type="button" onClick={() => void signInWithGoogle()} disabled={authBusy}><img src="https://thesvg.org/icons/google/default.svg" width="20" height="20" alt="" aria-hidden="true" />Continue with Google</button><div className="auth-divider"><span>or continue with email</span></div></>}<form className="auth-form" onSubmit={authenticate}><label>Email address<input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></label>{authMode !== 'forgot' && <label>Password<span className="password-field"><input type={showPassword ? 'text' : 'password'} autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} minLength={6} required value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 6 characters" /><button type="button" className="password-visibility" onClick={() => setShowPassword(visible => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}</button></span></label>}{authMode === 'signin' && <button type="button" className="forgot-link" onClick={() => { setAuthMode('forgot'); setAuthMessage('') }}>Forgot password?</button>}{authMessage && <p className={authMessageSuccess ? 'auth-success' : 'form-error'} role={authMessageSuccess ? 'status' : 'alert'}>{authMessage}</p>}<button className="primary-button full-button" disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'forgot' ? 'Send reset link' : authMode === 'signin' ? 'Sign in' : 'Create account'}</button></form><p className="auth-switch">{authMode === 'forgot' ? <button type="button" onClick={() => { setAuthMode('signin'); setAuthMessage('') }}>Back to sign in</button> : <>{authMode === 'signin' ? 'New to the tracker?' : 'Already have an account?'} <button type="button" onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); setAuthMessage('') }}>{authMode === 'signin' ? 'Create an account' : 'Sign in'}</button></>}</p><p className="privacy-note">Your expenses are private to your account.</p></div></main>

  return <main className={demoMode ? 'tracker-shell demo-mode' : 'tracker-shell'}>
    <header className="topbar">
      <a className="brand" href="#top" aria-label="Monthly Expense Tracker home"><span className="brand-mark"><ReceiptText size={20} /></span><span>Monthly Expense Tracker</span></a>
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
        <div className="profile-wrap" ref={profileRef}>
          <button type="button" className="profile-button" aria-label={profileOpen ? 'Close profile settings' : 'Open profile settings'} aria-expanded={profileOpen} aria-controls="profile-menu" onClick={() => setProfileOpen(open => !open)}><UserRound size={17} /></button>
          {profileOpen && <section className="profile-menu" id="profile-menu" aria-label="Profile settings">
            {demoMode ? <><p className="eyebrow">PREVIEW PROFILE</p><strong>Guest preview</strong><p className="profile-help">Demo changes stay in memory and are cleared when you leave.</p><button type="button" className="profile-signout" onClick={() => { setDemoMode(false); setProfileOpen(false) }}><LogOut size={15} /> Exit demo</button></> : <>
              <div className="profile-identity"><p className="eyebrow">ACCOUNT</p><span>{user?.email}</span></div>
              <form className="profile-form" onSubmit={saveProfile}><label>Display name<input type="text" autoComplete="name" maxLength={60} required value={profileName} onChange={event => setProfileName(event.target.value)} placeholder="Your name" /></label>{profileMessage && <p className={profileMessage === 'Profile updated.' ? 'profile-message success' : 'profile-message'} role="status">{profileMessage}</p>}<button type="submit" className="primary-button profile-save" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'}</button></form>
              <button type="button" className="profile-signout" onClick={() => { setProfileOpen(false); void supabase?.auth.signOut() }}><LogOut size={15} /> Sign out</button>
            </>}
          </section>}
        </div>
      </div>
    </header>

    <section className="welcome-row" id="top"><div><p className="eyebrow">{demoMode ? 'INTERACTIVE SAMPLE' : 'YOUR MONTHLY OVERVIEW'}</p><h1>Good spending starts with <span>clarity.</span></h1><p className="welcome-subtitle">{demoMode ? 'Try adding and editing expenses. Demo changes are not saved.' : 'Every little expense, thoughtfully accounted for.'}</p></div><div className="month-chip"><CalendarDays size={15} />{monthLabel(month)}</div></section>

    <section className="form-card"><div className="section-heading"><div><span className="section-icon"><Plus size={17} /></span><div><h2>{editingId ? 'Edit expense' : 'Add an expense'}</h2><p>{editingId ? 'Make your changes below' : 'A quick note keeps your budget on track'}</p></div></div>{editingId && <button className="cancel-edit" onClick={() => { setEditingId(null); setDraft(freshDraft()); setFormError('') }}><X size={15} /> Cancel</button>}</div><form className="expense-form" onSubmit={saveExpense}><label className="field date-field">Date<input type="date" required value={draft.expense_date} onChange={e => setDraft({ ...draft, expense_date: e.target.value })} /></label><label className="field title-field">What was it for?<input type="text" required maxLength={120} placeholder="e.g., Groceries, Fuel, Electricity Bill" value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label><label className="field amount-field">Amount<input type="number" min="0.01" step="0.01" required placeholder="0.00" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value })} /><span className="currency-prefix">₹</span></label><fieldset className="field mode-field"><legend>Paid with</legend><div className="mode-toggle"><button type="button" aria-pressed={draft.payment_mode === 'Cash'} className={draft.payment_mode === 'Cash' ? 'mode-option active cash-active' : 'mode-option'} onClick={() => setDraft({ ...draft, payment_mode: 'Cash' })}><Wallet size={15} />Cash</button><button type="button" aria-pressed={draft.payment_mode === 'Online'} className={draft.payment_mode === 'Online' ? 'mode-option active online-active' : 'mode-option'} onClick={() => setDraft({ ...draft, payment_mode: 'Online' })}><CreditCard size={15} />Online</button></div></fieldset><button className="primary-button submit-button" disabled={saving}>{saving ? 'Saving…' : editingId ? <><Check size={16} /> Update Expense</> : <><Plus size={17} /> Add Expense</>}</button></form>{formError && <p className="form-error" role="alert">{formError}</p>}</section>

    <ExpenseTrendChart expenses={expenses} month={month} />

    <section className="list-section"><div className="list-heading"><div><p className="eyebrow">YOUR ACTIVITY</p><h2>Expenses <span className="count-pill">{expenses.length}</span></h2></div><p className="sort-note"><ArrowDownToLine size={14} /> Newest first</p></div><div className="expense-list">{loading ? <div className="skeleton-list" aria-label="Loading expenses"><div /><div /><div /></div> : expenses.length === 0 ? <div className="empty-state"><span className="empty-icon"><Sparkles size={22} /></span><h3>A fresh month, a clean slate</h3><p>No expenses here yet. Add your first one above and your monthly picture will start to take shape.</p></div> : expenses.map(expense => <article className="expense-row" key={expense.id}><div className="date-tile"><span>{new Intl.DateTimeFormat('en-IN', { day: '2-digit' }).format(new Date(`${expense.expense_date}T00:00:00`))}</span><small>{new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(new Date(`${expense.expense_date}T00:00:00`))}</small></div><div className="expense-description"><h3>{expense.title}</h3><div className="expense-meta"><span>{dayLabel(expense.expense_date)}</span><span className={`payment-badge ${expense.payment_mode === 'Cash' ? 'cash-badge' : 'online-badge'}`}><span />{expense.payment_mode}</span></div></div><strong className="expense-amount">{rupees(Number(expense.amount))}</strong><div className="row-actions"><button className="icon-button" onClick={() => editExpense(expense)} aria-label={`Edit ${expense.title}`}><Edit2 size={16} /></button><button className="icon-button delete-button" onClick={() => void deleteExpense(expense)} aria-label={`Delete ${expense.title}`}><Trash2 size={16} /></button></div></article>)}</div></section>

    <section className="summary-card"><div className="summary-top"><div><p className="eyebrow">A LITTLE PERSPECTIVE</p><h2>Your month, summed up.</h2><p className="summary-month">{monthLabel(month)} · {expenses.length} {expenses.length === 1 ? 'expense' : 'expenses'}</p></div><span className="summary-symbol"><CircleDollarSign size={26} /></span></div><div className="metrics-grid"><div className="metric-box cash-metric"><span className="metric-label"><span className="metric-dot" />Cash spent</span><strong>{rupees(totals.cash)}</strong><small>Paid in person</small></div><div className="metric-box online-metric"><span className="metric-label"><span className="metric-dot" />Online spent</span><strong>{rupees(totals.online)}</strong><small>Card, UPI & transfers</small></div><div className="metric-box total-metric"><span className="metric-label">Grand total</span><strong>{rupees(grandTotal)}</strong><small>{monthLabel(month)}</small></div></div><div className="export-controls"><label className="export-format-label" htmlFor="export-format">Format<select id="export-format" value={exportFormat} onChange={event => setExportFormat(event.target.value as typeof exportFormat)}><option value="pdf">PDF document</option><option value="png">Image (PNG)</option><option value="csv">Spreadsheet (CSV)</option><option value="json">Data (JSON)</option></select></label><button className="download-button" onClick={() => void downloadBill()} disabled={loading}><ArrowDownToLine size={17} /> Download <span>{exportFormat.toUpperCase()}</span></button></div></section>

    <footer className="page-footer"><span>Made for mindful money moments.</span><span><span className="footer-dot" />{demoMode ? 'Demo data only' : 'Synced securely'}</span></footer>
    {notice && <div className="toast" role="status"><Check size={16} />{notice}</div>}
  </main>
}
