'use client'

import { useMemo, useState } from 'react'
import { Check, FileUp, Upload } from 'lucide-react'
import type { createClient } from '@/lib/supabase/client'
import type { CategoryRecord, HouseholdRole } from '@/components/expense-feature-panels'

type SupabaseClient = ReturnType<typeof createClient>
type ImportRow = { rowNumber: number; date: string; title: string; amount: number; payment_mode: 'Cash' | 'Online'; category_id: string | null; duplicate: 'existing' | 'file' | null; matchTitle?: string; include: boolean }
type Props = { supabase: SupabaseClient | null; householdId: string | null; userId: string | null; role: HouseholdRole | null; categories: CategoryRecord[]; expenses: { id: string; expense_date: string; title: string; amount: number }[]; demoMode: boolean; onReload: () => Promise<void>; onNotice: (message: string) => void }

const normalizeTitle = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const parseDate = (value: string) => {
  const clean = value.trim()
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const dayFirst = clean.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/)
  if (!iso && !dayFirst) return ''
  const year = Number(iso?.[1] ?? dayFirst?.[3])
  const month = Number(iso?.[2] ?? dayFirst?.[2])
  const day = Number(iso?.[3] ?? dayFirst?.[1])
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return ''
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}
const parseCsv = (text: string) => {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const source = text.replace(/^\uFEFF/, '')
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted && char === '"' && source[index + 1] === '"') { cell += '"'; index += 1 }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { row.push(cell); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      row.push(cell)
      if (row.some(value => value.trim())) rows.push(row)
      row = []
      cell = ''
    } else cell += char
  }
  if (quoted) throw new Error('The CSV contains an unfinished quoted field.')
  row.push(cell)
  if (row.some(value => value.trim())) rows.push(row)
  return rows
}
const toAmount = (value: string) => {
  const trimmed = value.trim()
  if (/^\s*-|^\s*\(.*\)\s*$/.test(trimmed)) return null
  const clean = trimmed.replace(/[₹$€£,\s]/g, '')
  const amount = Number(clean)
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : null
}
const canEdit = (role: HouseholdRole | null) => role === 'owner' || role === 'editor'

export function ExpenseImportPanel({ supabase, householdId, userId, role, categories, expenses, demoMode, onReload, onNotice }: Props) {
  const [rows, setRows] = useState<ImportRow[]>([])
  const [fileName, setFileName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [aiConsent, setAiConsent] = useState(false)
  const includedCount = useMemo(() => rows.filter(row => row.include).length, [rows])

  const handleFile = async (file?: File) => {
    setRows([])
    setError('')
    setFileName('')
    if (!file) return
    const extension = file.name.toLowerCase().split('.').pop()
    const isImage = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    const isCsv = extension === 'csv'
    const isText = extension === 'txt' || file.type === 'text/plain'
    const maxFileSize = isCsv ? 5 * 1024 * 1024 : 3 * 1024 * 1024
    if (file.size < 1 || file.size > maxFileSize) { setError(`Choose a ${isCsv ? 'CSV smaller than 5 MB' : 'text or image file smaller than 3 MB'}.`); return }
    if (!isCsv && !isText && !isImage) { setError('Choose a CSV, plain text, JPG, PNG, or WebP file.'); return }
    if (!isCsv && !aiConsent) { setError('Review and accept the AI processing notice before analyzing text or images.'); return }
    setBusy(true)
    try {
      if (!isCsv) {
        if (!supabase || !householdId || !canEdit(role)) throw new Error('Sign in as a household owner or editor to analyze an upload.')
        let content: string
        if (isImage) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('This image could not be read.'))
            reader.onerror = () => reject(new Error('This image could not be read.'))
            reader.readAsDataURL(file)
          })
          content = dataUrl
        } else {
          content = await file.text()
          if (!content.trim()) throw new Error('This text file is empty.')
        }
        const response = await fetch('/api/expense-import/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ householdId, kind: isImage ? 'image' : 'text', content, consent: aiConsent, categories: categories.filter(category => !category.archived).map(category => ({ id: category.id, name: category.name })) }),
        })
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || 'This file could not be analyzed.')
        const categoryByName = new Map(categories.map(category => [normalizeTitle(category.name), category.id]))
        const parsed: ImportRow[] = (result.transactions ?? []).map((item: { date?: string; title?: string; amount?: number; paymentMode?: string; category?: string }, index: number) => {
          const date = parseDate(item.date ?? '')
          const title = (item.title ?? '').trim().slice(0, 120)
          const amount = Number(item.amount)
          if (!date || !title || !Number.isFinite(amount) || amount <= 0) return null
          const roundedAmount = Math.round(amount * 100) / 100
          const existing = expenses.find(expense => expense.expense_date === date && normalizeTitle(expense.title) === normalizeTitle(title) && Number(expense.amount).toFixed(2) === roundedAmount.toFixed(2))
          return { rowNumber: index + 1, date, title, amount: roundedAmount, payment_mode: item.paymentMode?.toLowerCase() === 'cash' ? 'Cash' : 'Online', category_id: categoryByName.get(normalizeTitle(item.category ?? '')) ?? null, duplicate: existing ? 'existing' : null, matchTitle: existing?.title, include: !existing }
        }).filter((row: ImportRow | null): row is ImportRow => row !== null)
        if (!parsed.length) throw new Error('No clear transactions were found. Try a sharper image or the suggested format below.')
        setRows(parsed)
        setFileName(file.name)
        return
      }
      const rawRows = parseCsv(await file.text())
      if (rawRows.length < 2) throw new Error('Add a header row and at least one transaction.')
      if (rawRows.length > 1001) throw new Error('Import up to 1,000 transactions at a time.')
      const headers = rawRows[0].map(value => value.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' '))
      const findColumn = (names: string[]) => headers.findIndex(header => names.some(name => header === name || header.includes(name)))
      const dateIndex = findColumn(['date', 'transaction date', 'posting date'])
      const titleIndex = findColumn(['description', 'merchant', 'payee', 'narration', 'details', 'title'])
      const debitIndex = findColumn(['debit', 'withdrawal', 'spent'])
      const amountIndex = debitIndex >= 0 ? debitIndex : findColumn(['amount'])
      const creditIndex = findColumn(['credit', 'deposit', 'money in'])
      const directionIndex = findColumn(['transaction type', 'transaction direction', 'direction', 'dr cr'])
      if (dateIndex < 0 || titleIndex < 0 || amountIndex < 0) throw new Error('CSV needs date, description, and amount columns. Try headers such as Date, Description, Amount.')
      const modeIndex = findColumn(['payment mode', 'payment method', 'mode'])
      const categoryIndex = findColumn(['category'])
      const categoryByName = new Map(categories.map(category => [normalizeTitle(category.name), category.id]))
      const transactionDates = [...new Set(rawRows.slice(1).map(cells => parseDate(cells[dateIndex] ?? '')).filter(Boolean))]
      let existingExpenses = expenses
      if (supabase && householdId && transactionDates.length) {
        const { data, error: lookupError } = await supabase.from('expenses').select('id,expense_date,title,amount').eq('household_id', householdId).in('expense_date', transactionDates)
        if (lookupError) throw new Error('Existing expenses could not be checked for duplicates. Please try again.')
        existingExpenses = (data ?? []) as typeof expenses
      }
      const seenInFile = new Set<string>()
      const parsed: ImportRow[] = []
      for (const [offset, cells] of rawRows.slice(1).entries()) {
        const date = parseDate(cells[dateIndex] ?? '')
        const title = (cells[titleIndex] ?? '').trim().slice(0, 120)
        const direction = (cells[directionIndex] ?? '').trim().toLowerCase()
        const creditAmount = creditIndex >= 0 ? toAmount(cells[creditIndex] ?? '') : null
        const amount = toAmount(cells[amountIndex] ?? '')
        if (creditAmount !== null || /credit|deposit|refund|income|reversal/.test(direction) || !date || !title || amount === null) continue
        const key = `${date}|${normalizeTitle(title)}|${amount.toFixed(2)}`
        const duplicate = seenInFile.has(key) ? 'file' : null
        seenInFile.add(key)
        const existing = existingExpenses.find(item => item.expense_date === date && normalizeTitle(item.title) === normalizeTitle(title) && Number(item.amount).toFixed(2) === amount.toFixed(2))
        parsed.push({ rowNumber: offset + 2, date, title, amount, payment_mode: (cells[modeIndex] ?? '').toLowerCase().includes('cash') ? 'Cash' : 'Online', category_id: categoryByName.get(normalizeTitle(cells[categoryIndex] ?? '')) ?? null, duplicate: duplicate ?? (existing ? 'existing' : null), matchTitle: existing?.title, include: !(duplicate || existing) })
      }
      if (!parsed.length) throw new Error('No valid transactions found. Dates must use YYYY-MM-DD or DD/MM/YYYY and amounts must be greater than zero.')
      setRows(parsed)
      setFileName(file.name)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'This file could not be read as a CSV.')
    } finally { setBusy(false) }
  }

  const importRows = async () => {
    if (!supabase || !householdId || !userId || !canEdit(role)) return
    const selected = rows.filter(row => row.include)
    if (!selected.length) { setError('Select at least one transaction to import.'); return }
    setBusy(true)
    const { data, error: insertError } = await supabase.from('expenses').upsert(selected.map(row => ({ expense_date: row.date, title: row.title, amount: row.amount, payment_mode: row.payment_mode, category_id: row.category_id, household_id: householdId, user_id: userId, import_fingerprint: `${row.date}|${normalizeTitle(row.title)}|${row.amount.toFixed(2)}` })), { onConflict: 'household_id,import_fingerprint', ignoreDuplicates: true }).select('id')
    setBusy(false)
    if (insertError) { setError('Some transactions could not be imported. No existing expenses were changed.'); return }
    const importedCount = data?.length ?? 0
    setRows([])
    setFileName('')
    setError('')
    onNotice(importedCount ? `${importedCount} ${importedCount === 1 ? 'transaction imported' : 'transactions imported'}` : 'Those transactions were already imported')
    await onReload()
  }

  return <section className="import-panel" aria-labelledby="import-title">
    <div className="import-heading"><div><p className="eyebrow">BRING YOUR HISTORY</p><h2 id="import-title">Import &amp; reconcile</h2><p>Import transactions from CSV, text notes, or a clear photo. Review matches and possible duplicates before saving.</p></div><FileUp size={21} aria-hidden="true" /></div>
    {demoMode ? <p className="feature-footnote">CSV import is available in your signed-in household. The guest demo stays isolated.</p> : role === 'viewer' ? <p className="feature-footnote">Only household owners and editors can import transactions.</p> : <>
      <label className="insight-consent"><input type="checkbox" checked={aiConsent} onChange={event => setAiConsent(event.target.checked)} disabled={busy} /><span>Before analysis, I agree to send the selected text or image and category names to Google Gemini through Vercel AI Gateway to extract transactions. CSV files are parsed locally. Only transactions I select are saved.</span></label>
      <label className="import-file-label"><Upload size={16} /><span>{fileName || (busy ? 'Analyzing file…' : 'Choose CSV, text, or image')}</span><input type="file" accept=".csv,.txt,text/csv,text/plain,image/jpeg,image/png,image/webp" onChange={event => void handleFile(event.target.files?.[0])} disabled={busy} /></label>
      <p className="import-help">CSV stays on this device and supports up to 1,000 rows. Text and JPG, PNG, or WebP images are sent to Google Gemini through Vercel AI Gateway only after you accept the notice above; the original file is not saved by the app. Review every extracted transaction before importing. For best results, use one transaction per line in this format: <strong>Date | Description | Amount | Category | Payment method</strong> (for example: 2026-11-25 | Groceries | 850.00 | Food | UPI). Text files support up to 100,000 characters; text/image files must be smaller than 3 MB.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {rows.length > 0 && <><div className="import-review-heading"><strong>{rows.length} valid rows · {rows.filter(row => row.duplicate).length} possible duplicates</strong><button type="button" className="secondary-action" onClick={() => setRows(current => current.map(row => ({ ...row, include: !row.include })))}>{rows.some(row => !row.include) ? 'Select all' : 'Clear selection'}</button></div><div className="import-preview" role="region" aria-label="Transactions to review"><div className="import-preview-header"><span>Import</span><span>Date &amp; description</span><span>Amount</span></div>{rows.map((row, index) => <label className={row.duplicate ? 'import-row is-duplicate' : 'import-row'} key={`${row.rowNumber}-${row.date}-${index}`}><input type="checkbox" checked={row.include} onChange={event => setRows(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, include: event.target.checked } : item))} /><span><strong>{row.title}</strong><small>{row.date}{row.duplicate === 'existing' ? ` · possible match: ${row.matchTitle}` : row.duplicate === 'file' ? ' · repeated in this file' : ''}</small></span><strong>{new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(row.amount)}</strong></label>)}</div><button type="button" className="primary-button import-submit" onClick={() => void importRows()} disabled={busy || includedCount === 0}><Check size={15} /> Import {includedCount} {includedCount === 1 ? 'transaction' : 'transactions'}</button></>}
    </>}
  </section>
}
