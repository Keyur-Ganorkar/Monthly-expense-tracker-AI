# Monthly Expense Tracker

A private, household-aware expense tracker designed to make everyday spending easier to record, understand, and plan. The product brings expense entry, budgets, recurring costs, shared household workflows, reports, and optional AI-assisted insights into one responsive interface.

> **Project status:** Working product prototype with a broad set of implemented workflows. Production readiness still depends on configuring the connected services, applying the database migrations, and validating the deployment in its target environment.

## Why this product exists

Small purchases, regular bills, and shared household costs can be hard to keep in one place. This project imagines a calm, practical tool that helps people answer three questions: **Where did our money go? What is coming up? What should we pay attention to next?**

The product is built around a few principles:

- Make recording and finding expenses straightforward.
- Turn transaction history into useful monthly and yearly views.
- Let a household collaborate with clear roles and boundaries.
- Keep optional AI assistance transparent and grounded in available data.
- Treat financial records and receipt files as private by default.

## What it can do

### Record and review spending

- Create, edit, search, filter, and remove expenses.
- Organize expenses by household-defined categories and payment method (cash or online).
- Browse monthly, annual, all-time, and custom date ranges.
- View spending trends and annual summaries.
- Export reports as PDF, CSV, JSON, or PNG.
- Attach private receipt images or PDFs to expenses.

### Plan ahead

- Set overall or category-specific monthly budgets and see progress against spending.
- Configure recurring expense schedules (weekly, monthly, or yearly), pause or resume them, and add due occurrences.
- Track income and bill schedules in the household cash-flow area.
- Review financial alerts and adjust their setting.

### Work as a household

- Use a personal household or create a shared household.
- Invite household members with owner, editor, or viewer access, and accept invitation links.
- Manage categories, budgets, recurring expenses, and membership according to role.
- Review the household expense activity history and see which member recorded an entry.

### Import and understand data

- Analyze a plain-text statement or a JPG, PNG, or WebP image to prepare expense rows for review and import.
- Review a duplicate-aware import workflow before saving records.
- Request an optional AI spending summary based on aggregated recent monthly and category totals.
- Try the interface in demo mode without connecting an account.

AI-generated extraction and summaries are assistive features, not financial advice. Imported rows should be reviewed before they are saved.

## Typical user flow

1. **Start:** Explore demo mode or create an account / sign in.
2. **Set up:** Use a personal household or create one for a family or shared home.
3. **Add records:** Enter expenses manually, attach receipts, or analyze a supported text/image statement and review the proposed rows.
4. **Organize:** Assign categories and payment methods; set monthly budgets and recurring schedules.
5. **Collaborate:** Invite household members and assign an appropriate role.
6. **Understand:** Search activity, compare periods, review charts and cash flow, and optionally ask for a spending summary.
7. **Take it with you:** Export reports in a format that fits the task.

## How the product was imagined and built

The product began with a practical idea: expense tracking should be useful to a household, not just a list of isolated transactions. The design direction paired a clear, responsive dashboard with monthly spending summaries, while the product direction expanded iteratively into planning, household collaboration, statement import, receipts, and optional insights.

### Representative prompt and iteration flow

The following is a **condensed reconstruction of the product brief and iteration themes**, not a verbatim export of the full chat transcript:

> Build a polished, responsive monthly expense tracker for individuals and households. Make it easy to record and categorize expenses, review spending by month and year, set budgets, manage recurring expenses, and share a household with role-based access. Add statement import from text or images with a review step, receipt attachments, exportable reports, and optional AI summaries. Keep the experience clear on desktop and mobile, protect financial data, and preserve existing behavior as new features are added.

Development then followed an iterative product workflow:

1. **Imagine the core experience:** Define who the tracker serves and the main task—logging and understanding household expenses.
2. **Build the foundation:** Shape the dashboard, expense entry, categories, reporting periods, and visual summaries.
3. **Add real persistence and access:** Connect authentication and database-backed household records rather than relying on browser-only storage.
4. **Expand the household workflow:** Add roles, invitations, budgets, recurring items, cash-flow records, and activity history.
5. **Reduce manual work:** Add statement analysis, duplicate-aware import, receipt storage, and export options.
6. **Add careful assistance:** Add optional AI insights with explicit consent, bounded inputs, and non-judgmental summaries based on aggregates.
7. **Refine and document:** Review responsive behavior, preserve intended functionality, and record setup, capabilities, and future opportunities.

A recurring design and quality prompt throughout the iterations was: **keep controls and content usable at different screen sizes, make every action understandable, and avoid changing unrelated behavior while improving the requested flow.**

## Technology

- **Next.js 16 App Router** and **React 19** with TypeScript
- **Tailwind CSS 4** for styling
- **Supabase** for authentication and persistent relational data
- **Vercel Blob** for private receipt-file storage
- **Vercel AI Gateway** with the configured Gemini model for statement analysis and optional spending summaries
- **Recharts** for data visualization
- **jsPDF** and **jspdf-autotable** for PDF exports

## Run locally

Use Node.js compatible with the project dependencies and pnpm (the repository declares `pnpm@12.3.4`). From the repository root:

```bash
pnpm install
pnpm dev
```

Open the local URL printed by Next.js.

### Service configuration

The application relies on connected project services. Configure the following values in the local environment file or hosting platform environment settings; **never commit secrets**:

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public client key used by the Supabase browser/server client |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged operations, including the AI-insight rate-limit check |
| `BLOB_READ_WRITE_TOKEN` | Server-side access for private receipt uploads and downloads |
| `NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL` | Optional authentication callback URL override for development |

AI features use Vercel AI Gateway through the runtime; do not add a provider API key to the repository. Keep server-only credentials out of `NEXT_PUBLIC_*` variables and do not expose them to the browser.

### Database setup

Apply the SQL migrations in [`supabase/migrations/`](supabase/migrations/) to the Supabase project before using the corresponding database-backed features. They define and evolve the application schema and supporting functions. Review and apply migrations through the deployment's approved Supabase workflow; keep production and development databases separate.

For authentication, configure the Supabase sign-in methods and allowed redirect URLs to match the URLs where the app will run. The application includes authentication callback handling under `app/auth/`.

## Project structure

```text
app/                    Next.js route, layout, auth callback, and API handlers
components/             Expense tracker and feature panels
lib/supabase/           Supabase browser and server clients
supabase/migrations/    Database schema and function migrations
```

## Quality checks

The repository provides a TypeScript check:

```bash
pnpm typecheck
```

For a release, also verify the main flows against a configured Supabase/Blob environment: sign-in, household permissions, expense create/edit/delete, receipt access, import review and duplicate handling, report exports, recurring expenses, and optional AI consent/limits. Test narrow and wide layouts and validate database policies in the target environment. A local typecheck by itself does not certify a production deployment.

## Privacy and responsible use

- Household data is accessed through authenticated Supabase sessions and membership-aware application flows.
- Receipt uploads are stored as private blobs and served through authenticated application routes.
- AI statement analysis and insight generation send submitted content or derived spending aggregates to the configured AI service. Use these features only when comfortable with that processing; the insight flow requires consent.
- Do not commit environment files, credentials, real statements, receipt images, or personal financial data.
- This product is for personal organization and awareness; it does not provide financial, tax, or investment advice.

## What it has achieved—and what it could enable

**Today:** The project brings manual tracking, household collaboration, planning tools, reporting, receipt handling, statement-assisted entry, and optional AI summaries into one product experience. Its main achievement is turning a simple expense log into a household financial-awareness workflow.

**Next opportunities:** A production release could add deeper usability research, accessibility and device testing, automated end-to-end coverage, onboarding improvements, richer import formats, configurable currencies, and user-requested planning insights. These are potential next steps, not claims about completed functionality.

## Contributing

Open an issue or pull request with a focused description of the problem, the intended behavior, and the affected workflow. Avoid including real financial records in screenshots or test fixtures.
