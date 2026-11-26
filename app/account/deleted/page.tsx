import Link from 'next/link'
import { Check, ReceiptText } from 'lucide-react'
import { PrivacyThemeSync } from '@/components/privacy-theme-sync'

export const metadata = {
  title: 'Account deleted | Monthly Expense Tracker',
  description: 'Your account deletion request has completed.',
  robots: { index: false, follow: false },
}

export default function AccountDeletedPage() {
  return <main className="privacy-page">
    <PrivacyThemeSync />
    <div className="privacy-wrap">
      <header className="privacy-hero">
        <span className="privacy-brand"><Check size={20} aria-hidden="true" /></span>
        <p className="eyebrow">ACCOUNT CONTROLS</p>
        <h1>Your account is deleted</h1>
        <p>Your sign-in account and the personal household records you owned have been removed. Shared household records remain available to the other members, with your creator details anonymized.</p>
      </header>
      <section className="privacy-card"><span className="privacy-card-icon"><ReceiptText size={18} aria-hidden="true" /></span><div><h2>Need help?</h2><p>For support or privacy requests, email <a href="mailto:moneysupportkeyur@gmail.com">moneysupportkeyur@gmail.com</a>. Please retain any confirmation details you need.</p></div></section>
      <footer className="privacy-footer"><span>Monthly Expense Tracker</span><Link href="/">Return to sign in</Link></footer>
    </div>
  </main>
}
