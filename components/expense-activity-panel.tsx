'use client'

import { Activity } from 'lucide-react'

export type ExpenseActivityRecord = { id: string; actor_id: string | null; actor_name: string | null; expense_id: string; event_type: 'created' | 'updated' | 'deleted'; expense_title: string; amount: number; expense_date: string; created_at: string }
type Props = { events: ExpenseActivityRecord[]; userId: string | null }
const currency = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount)

const newestFirst = (a: ExpenseActivityRecord, b: ExpenseActivityRecord) => Date.parse(b.created_at) - Date.parse(a.created_at)

export function ExpenseActivityPanel({ events, userId }: Props) {
  return <section className="activity-panel" aria-labelledby="activity-title">
    <div className="activity-heading"><div><p className="eyebrow">SHARED HOUSEHOLD</p><h2 id="activity-title">Recent activity</h2><p>Changes to expenses, with the household member who made them.</p></div><Activity size={20} aria-hidden="true" /></div>
    {events.length ? <ol className="activity-list">{[...events].sort(newestFirst).map(event => <li key={event.id}><span className={`activity-marker ${event.event_type}`} aria-hidden="true" /><div><strong>{event.actor_id === userId ? 'You' : event.actor_name || (event.actor_id ? `Member ${event.actor_id.slice(0, 6)}` : 'Former member')} {event.event_type} an expense</strong><span>{event.expense_title} · {currency(Number(event.amount))}</span><small>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(event.created_at))}</small></div></li>)}</ol> : <p className="feature-empty">New expense activity will appear here.</p>}
  </section>
}
