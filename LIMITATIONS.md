# Product limitations and capacity notes

This file records limitations confirmed in the current application code. Provider quotas can change and depend on the plans attached to the deployed project; check the Supabase and Vercel billing pages before quoting exact production capacity. Reviewed: November 26, 2026.

> **Release note:** The current product release is ready to use, and a new version with additional features is coming soon. The limits below describe the current version; this document will be revised when upcoming changes are confirmed.

## Capacity at a glance

| Area | Current application limit | What to tell users |
| --- | --- | --- |
| Accounts and active users | No fixed account-count limit is enforced by this app. | The practical ceiling depends on the Supabase Auth plan and project resources. Provider monthly active users (MAU) are not the same as total registered accounts. |
| Household members and households | No fixed maximum is enforced in the application code. | A household can invite members according to the available roles and permissions; actual scale depends on the database plan and performance. |
| Expense records | No general per-user, per-household, or total expense-record cap is enforced by the app. | Database capacity and query performance still apply. The AI summary has a separate 5,000-record limit (see below). |
| Receipt file size | 3 MB maximum per receipt. JPG, PNG, WebP, and PDF are accepted. | This is a per-file app limit, not a total storage allowance. |
| Total receipt storage | No per-account or per-household quota is enforced in app code. | Private files use Vercel Blob; total capacity and any usage charges depend on the connected Vercel plan. |
| Database storage | No app-defined storage quota. | Expense records, household data, categories, budgets, schedules, and metadata use Supabase database storage. Its quota is separate from Blob file storage. |

## Import and AI limits

- Statement analysis accepts one JPG, PNG, or WebP image of up to 3 MB, or text up to 100,000 characters.
- One analysis can return at most 500 transaction rows. Review and select the rows before importing; extraction may omit unclear entries and should not be treated as guaranteed or error-free.
- AI statement analysis and AI spending summaries each share a limit of one AI request per user per minute.
- A spending summary analyzes six months of household data and is limited to 5,000 expenses in that period. If the household exceeds that, narrow the period or use the regular reports instead.
- AI features require explicit consent. The app sends the selected statement text/image for extraction, and sends aggregated monthly/category spending totals for summaries, to the configured AI service through Vercel AI Gateway. See `/privacy` for the product's current data-flow summary.
- AI extraction and summaries are assistive only, can be inaccurate, and are not financial, tax, or investment advice.

## Other product constraints

- Amounts and reports are presented in Indian rupees (INR); multi-currency conversion is not implemented.
- Recurring expense schedules support weekly, monthly, and yearly intervals, but are not automatic: a household member must use **Add due expenses** to create due entries.
- Receipt uploads and access require sign-in and appropriate household permissions. Viewers cannot create or change records or attach receipts.
- Demo-mode changes are temporary and are not saved to a user account.
- The app does not connect to bank accounts or automatically sync transactions. Users add expenses manually or use the supported statement-import workflow.
- Account deletion affects personal versus shared-household records differently. Shared data may remain for the household, with creator attribution anonymized and ownership reassigned where possible. Review the in-app deletion explanation before confirming deletion.

## Provider plan reference

Supabase and Vercel quotas are plan-specific and may change. The Supabase pricing page currently lists, for its Free tier, 50,000 monthly active users, 500 MB database size, and 1 GB file storage. Treat these as a provider-plan reference only—not as a guarantee about this project's current billing plan. Check the project's Supabase **Billing** page for its actual Auth MAU and database allowances. Receipt blobs are billed/limited separately through Vercel Blob, so check Vercel **Storage** and **Usage** for the deployed project.

- [Supabase pricing](https://supabase.com/pricing)
- [Supabase usage and billing](https://supabase.com/docs/guides/platform/manage-your-usage)
- [Vercel Blob documentation](https://vercel.com/docs/storage/vercel-blob)

## Before quoting capacity or launching publicly

1. Confirm the Supabase plan, database usage, Auth MAU, and any overage/billing settings for the production project.
2. Confirm the Vercel plan and Blob storage/bandwidth usage for production. Do not present the 3 MB receipt limit as the total storage quota.
3. Monitor database and Blob usage as real users and receipt files grow; no app-level per-account quota currently prevents one household from consuming a large share of available storage.
4. Complete the operator, jurisdiction, retention, provider/transfer, and privacy-rights details called out on `/privacy` before representing that page as a complete legal privacy notice.

## Implementation references

- Receipt limits and allowed formats: `app/api/receipts/route.ts`
- Statement import limits and AI request throttling: `app/api/expense-import/analyze/route.ts`
- AI summary time window, record cap, and throttling: `app/api/insights/route.ts`
- Household roles, recurring schedules, and user-facing feature guidance: `components/expense-feature-panels.tsx`
- Product privacy/data-flow summary: `app/privacy/page.tsx`
