'use client'

import { FormEvent, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check } from 'lucide-react'
import { SharedLedgerMark } from '@/components/shared-ledger-mark'
import { createClient } from '@/lib/supabase/client'

export function ResetPassword() {
  const router = useRouter()
  const [supabase, setSupabase] = useState<ReturnType<typeof createClient> | null>(null)
  const [ready, setReady] = useState(false)
  const [hasSession, setHasSession] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    const client = createClient()
    setSupabase(client)
    let active = true
    client.auth.getSession().then(({ data }) => {
      if (active) { setHasSession(Boolean(data.session)); setReady(true) }
    })
    return () => { active = false }
  }, [])

  const updatePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setMessage('')
    if (password.length < 8) { setMessage('Choose a password with at least 8 characters.'); return }
    if (password !== confirmPassword) { setMessage('Those passwords don’t match.'); return }
    if (!supabase) return
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) setMessage('Your password couldn’t be updated. Request a new reset link and try again.')
    else { setSuccess(true); setMessage('Your password has been updated.'); window.setTimeout(() => router.replace('/'), 1400) }
    setBusy(false)
  }

  if (!ready) return <main className="loader-screen" aria-busy="true"><span className="loader-mark" role="status"><SharedLedgerMark size={36} /><span className="sr-only">Loading</span></span></main>

  return <main className="auth-screen"><section className="auth-card"><div className="brand-mark">{success ? <Check size={21} /> : <SharedLedgerMark size={26} />}</div><p className="eyebrow">ACCOUNT SECURITY</p><h1>Set a new password</h1>{!hasSession ? <><p className="auth-copy">This reset link is invalid or has expired. Request a fresh link from the sign-in screen.</p><button className="primary-button full-button" onClick={() => router.replace('/')}>Back to sign in</button></> : <><p className="auth-copy">Choose a strong new password for your expense tracker account.</p><form className="auth-form" onSubmit={updatePassword}><label>New password<input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" /></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Enter it again" /></label>{message && <p className={success ? 'auth-success' : 'form-error'} role="status">{message}</p>}<button className="primary-button full-button" disabled={busy || success}>{busy ? 'Updating…' : 'Update password'}</button></form></>}</section></main>
}
