import Link from 'next/link'
import { ArrowLeft, UserRoundX } from 'lucide-react'
import { AccountDeletionForm } from '@/components/account-deletion-form'
import { PrivacyThemeSync } from '@/components/privacy-theme-sync'

export const metadata = {
  title: 'Delete account | Monthly Expense Tracker',
  description: 'Review what happens to your personal and shared household data when you delete your account.',
}

export default function DeleteAccountPage() {
  return <main className="privacy-page">
    <PrivacyThemeSync />
    <div className="privacy-wrap">
      <Link className="privacy-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> Back to the tracker</Link>
      <header className="privacy-hero">
        <span className="privacy-brand"><UserRoundX size={20} aria-hidden="true" /></span>
        <p className="eyebrow">ACCOUNT CONTROLS</p>
        <h1>Delete your account</h1>
        <p>Review how deletion affects your personal records and any household you share before you continue.</p>
      </header>
      <div className="privacy-sections">
        <section className="privacy-card"><span className="privacy-card-icon"><UserRoundX size={18} aria-hidden="true" /></span><div><h2>Your personal household</h2><p>If you are its only member and owner, that household and its records are removed, including its receipt files.</p></div></section>
        <section className="privacy-card"><span className="privacy-card-icon"><UserRoundX size={18} aria-hidden="true" /></span><div><h2>Shared household records</h2><p>Shared expenses, income, schedules, budgets, and activity remain available to the household. Your creator attribution is removed or shown as “Former member.” Ownership moves to the longest-serving remaining editor. If there is no editor, first promote a remaining member to editor; deletion will stop rather than orphan the household.</p></div></section>
      </div>
      <div className="account-delete-panel"><h2>Confirm account deletion</h2><p>Enter your account email, then type DELETE. Your active signed-in session and matching email are checked before the deletion request is submitted.</p><AccountDeletionForm /></div>
      <p className="privacy-footnote">If a technical failure happens after records are prepared but before the identity is removed, the page will explain the next step. For support with account deletion, email <a href="mailto:moneysupportkeyur@gmail.com">moneysupportkeyur@gmail.com</a>.</p>
    </div>
  </main>
}
