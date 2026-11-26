'use client'

import { useState } from 'react'
import { Sparkles } from 'lucide-react'

type ExpenseInsightCoachProps = { householdId: string; demoMode?: false }

export function ExpenseInsightCoach({ householdId }: ExpenseInsightCoachProps) {
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [insight, setInsight] = useState('')
  const [error, setError] = useState('')

  const requestInsight = async () => {
    if (!consent || busy) return
    setBusy(true)
    setError('')
    setInsight('')
    try {
      const response = await fetch('/api/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ householdId, consent }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) throw new Error(result?.error ?? 'The summary could not be created. Please try again.')
      setInsight(typeof result?.insight === 'string' ? result.insight : '')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The summary could not be created. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="insight-card" aria-labelledby="insight-title">
    <div className="insight-heading"><span className="insight-icon"><Sparkles size={17} aria-hidden="true" /></span><div><p className="eyebrow">OPTIONAL AI COACH</p><h2 id="insight-title">Find a little perspective</h2><p>Get a short reflection on your last six months of household spending.</p></div></div>
    <label className="insight-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /><span>I agree to send monthly spending totals and category totals to Google Gemini through Vercel AI Gateway to generate this summary. Expense names, notes, receipts, and account details are not sent.</span></label>
    <div className="insight-actions"><button type="button" className="secondary-action" disabled={!consent || busy} onClick={() => void requestInsight()}>{busy ? 'Preparing your summary…' : insight ? 'Refresh summary' : 'Generate my summary'}</button><span>Your data is not saved by this app as an AI conversation. AI provider processing terms apply.</span></div>
    {error && <p className="insight-message" role="alert">{error}</p>}
    {insight && <div className="insight-result" aria-live="polite"><h3>Your spending snapshot</h3>{insight.split(/\n+/).filter(Boolean).map((line, index) => <p key={`${index}-${line.slice(0, 24)}`}>{line.replace(/^[-*•]\s*/, '')}</p>)}<p className="insight-disclaimer">For reflection only—not financial, tax, or investment advice.</p></div>}
  </section>
}
