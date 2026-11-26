import Link from 'next/link'
import { ArrowLeft, LockKeyhole, ReceiptText, UsersRound } from 'lucide-react'
import { PrivacyThemeSync } from '@/components/privacy-theme-sync'

export const metadata = {
  title: 'Data & privacy | Monthly Expense Tracker',
  description: 'Understand what the expense tracker stores, how household sharing works, and how statement imports are handled.',
}

const sections = [
  {
    icon: ReceiptText,
    title: 'What you add',
    body: 'Your account may contain your email and display name, expenses, categories, budgets, income and bill schedules, household activity, and receipts you attach. CSV statements are read in your browser; only the transactions you choose to import are saved. The original statement file is not uploaded.',
  },
  {
    icon: UsersRound,
    title: 'Household sharing',
    body: 'Data belongs to the selected household workspace. Owners and editors can manage transactions; viewers have read-only access. People you invite can see information available to their role, so invite only people you trust.',
  },
  {
    icon: LockKeyhole,
    title: 'Storage and access',
    body: 'Sign-in is handled by Supabase Auth. Household records are stored in Supabase and receipt files use private Vercel Blob storage, delivered through an authenticated route. The app does not connect directly to bank accounts; statement import is a manual, optional action.',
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
        <h1>Data &amp; privacy</h1>
        <p>Here is a plain-language overview of how this tracker handles the information you choose to add.</p>
      </header>
      <div className="privacy-sections">
        {sections.map(({ icon: Icon, title, body }) => <section className="privacy-card" key={title}>
          <span className="privacy-card-icon"><Icon size={18} aria-hidden="true" /></span>
          <div><h2>{title}</h2><p>{body}</p></div>
        </section>)}
        <section className="privacy-card privacy-demo-card">
          <span className="privacy-card-icon"><ReceiptText size={18} aria-hidden="true" /></span>
          <div><h2>Demo and account controls</h2><p>Demo changes stay in memory and are cleared when you exit. You can export your expense reports and delete individual expenses in the app. Account-level deletion and a support contact are not yet available in the product; the operator must provide a verified deletion request process and contact before a public launch.</p></div>
        </section>
      </div>
      <p className="privacy-footnote">This overview describes current app behavior and is not a substitute for a complete privacy notice. Before launch, the product operator should add its legal identity, contact details, retention periods, and any notices required in its markets.</p>
      <footer className="privacy-footer"><span>Monthly Expense Tracker</span><Link href="/">Return to sign in</Link></footer>
    </div>
  </main>
}
