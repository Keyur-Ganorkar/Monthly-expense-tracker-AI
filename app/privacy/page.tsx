import Link from 'next/link'
import { ArrowLeft, Bot, Database, FileText, LockKeyhole, ReceiptText, ShieldAlert, Trash2, UsersRound } from 'lucide-react'
import { PrivacyThemeSync } from '@/components/privacy-theme-sync'

export const metadata = {
  title: 'Privacy & data controls | Monthly Expense Tracker',
  description: 'A plain-language draft explaining expense data, household sharing, optional AI summaries, storage, and account deletion.',
}

const sections = [
  {
    icon: ReceiptText,
    title: 'Information you add',
    body: 'The app handles your sign-in email and optional display name, expense dates, titles and amounts, payment method, categories, budgets, income and bill schedules, household membership/activity, and receipt files you choose to attach. It does not connect to bank accounts. CSV statements are parsed in your browser. If you explicitly consent to AI extraction, selected plain-text or image statement contents and category names are sent to Google Gemini through Vercel AI Gateway; only transactions you select are saved by the app, not the original statement file.',
  },
  {
    icon: UsersRound,
    title: 'Shared household access',
    body: 'Records belong to a household workspace. Members can see data available to their household role; editors can make changes and viewers have read-only access. Invite only people you trust. A copied tracker URL is not an access-control mechanism—the household membership is.',
  },
  {
    icon: Database,
    title: 'Services that process data',
    body: 'Supabase provides sign-in and database hosting. Receipt attachments use private Vercel Blob storage and are delivered through an authenticated app route. Vercel Analytics is enabled in production. These providers process information under their own service terms; the operator must review and link the applicable terms and transfer disclosures before launch.',
  },
  {
    icon: Bot,
    title: 'Optional AI spending summary',
    body: 'Only when you check the consent box and request a summary, the app sends six-month monthly totals, category totals, and the number of expenses to Google Gemini through Vercel AI Gateway. It does not send transaction titles, notes, receipt files, or your account email. The app does not save an AI conversation; it keeps a per-account cooldown timestamp to limit repeated requests, which is removed when the account is deleted. The AI provider may process the aggregate under its own terms. This feature is optional and is not financial, tax, or investment advice.',
  },
  {
    icon: LockKeyhole,
    title: 'Security and retention',
    body: 'Household data access is protected by Supabase row-level security and private receipt delivery. Data remains in the relevant database or storage provider while the account and household records exist, subject to provider backups and operational limits. The app operator has not supplied a specific retention schedule or backup-erasure window; these must be verified and described before launch.',
  },
  {
    icon: Trash2,
    title: 'Account deletion and shared records',
    body: 'You can request deletion from Account settings using your signed-in session and a typed confirmation. A personal household you own with no other members and its records are removed. Shared records remain for the household, with your creator attribution anonymized; ownership transfers to the longest-serving remaining editor. Deletion is stopped if a shared household has no remaining editor, so it can be safely reassigned first. Provider backup expiry may take longer than the live-record deletion.',
  },
]

export default function PrivacyPage() {
  return <main className="privacy-page">
    <PrivacyThemeSync />
    <div className="privacy-wrap">
      <Link className="privacy-back" href="/"><ArrowLeft size={16} aria-hidden="true" /> Back to the tracker</Link>
      <header className="privacy-hero">
        <span className="privacy-brand"><ReceiptText size={20} aria-hidden="true" /></span>
        <p className="eyebrow">YOUR DATA, EXPLAINED</p>
        <h1>Privacy &amp; data controls</h1>
        <p>This draft describes the app&apos;s current behavior in plain language. It is not yet a complete, legally reviewed privacy notice.</p>
      </header>
      <section className="privacy-launch-alert" role="note" aria-labelledby="privacy-launch-title">
        <ShieldAlert size={19} aria-hidden="true" />
        <div><h2 id="privacy-launch-title">Operator details still needed before public launch</h2><p>The app owner has not provided a legal/business name, privacy contact, approved policy URL, applicable jurisdictions, or verified retention schedule. Those details cannot be safely invented. This page is a transparent product-data draft, not a substitute for legal review.</p></div>
      </section>
      <div className="privacy-sections">
        {sections.map(({ icon: Icon, title, body }) => <section className="privacy-card" key={title}>
          <span className="privacy-card-icon"><Icon size={18} aria-hidden="true" /></span>
          <div><h2>{title}</h2><p>{body}</p></div>
        </section>)}
        <section className="privacy-card privacy-demo-card">
          <span className="privacy-card-icon"><FileText size={18} aria-hidden="true" /></span>
          <div><h2>Your choices</h2><p>Export your reports from the tracker, choose whether to request AI summaries, and delete your account from account settings. To request access, correction, or help before a privacy email is published, use the contact details supplied by the operator when available.</p><Link href="/account/delete" className="privacy-action-link">Review account deletion</Link></div>
        </section>
      </div>
      <p className="privacy-footnote">Before enabling public signups, have the operator or qualified counsel complete the missing identity, contact, legal-basis, jurisdiction, retention, provider/transfer, and rights-request disclosures and replace this draft with the approved notice.</p>
      <footer className="privacy-footer"><span>Monthly Expense Tracker · Draft notice</span><Link href="/">Return to the tracker</Link></footer>
    </div>
  </main>
}
