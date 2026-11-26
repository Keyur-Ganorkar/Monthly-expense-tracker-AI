'use client'

import { useState } from 'react'
import { createClient } from '@/lib/supabase/client'

export function AccountDeletionForm() {
  const [email, setEmail] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const deleteAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (confirmation !== 'DELETE') { setMessage('Type DELETE exactly to confirm.'); return }
    if (!window.confirm('This permanently deletes your account and personal household data. Continue?')) return

    setBusy(true)
    setMessage('')
    const supabase = createClient()
    try {
      const normalizedEmail = email.trim()
      const response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, confirmation }),
      })
      const result = await response.json().catch(() => null)
      if (!response.ok) {
        setMessage(result?.error ?? 'Your account could not be deleted. No account was removed; please try again.')
        return
      }
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
      window.location.assign('/account/deleted')
    } catch {
      setMessage('Your account could not be deleted. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  return <form className="account-delete-form" onSubmit={deleteAccount}>
    <label>Email on the account<input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
    <label>Type DELETE to confirm<input type="text" autoComplete="off" required value={confirmation} onChange={event => setConfirmation(event.target.value)} /></label>
    <p className="delete-warning">Your signed-in session, matching account email, and typed confirmation are required. Deletion cannot be undone.</p>
    {message && <p className="delete-message" role="alert">{message}</p>}
    <button className="danger-button" type="submit" disabled={busy || confirmation !== 'DELETE'}>{busy ? 'Deleting account…' : 'Permanently delete account'}</button>
  </form>
}
