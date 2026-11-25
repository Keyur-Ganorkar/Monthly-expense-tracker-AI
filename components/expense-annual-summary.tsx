import type { CategoryRecord } from '@/components/expense-feature-panels'

type AnnualExpense = { amount: number; category_id: string | null }

type Props = {
  year: number
  expenses: AnnualExpense[]
  categories: CategoryRecord[]
  previousYearTotal: number
}

const currency = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount)

export function ExpenseAnnualSummary({ year, expenses, categories, previousYearTotal }: Props) {
  const total = expenses.reduce((sum, expense) => sum + Number(expense.amount), 0)
  const categoryTotals = new Map<string, number>()
  for (const expense of expenses) {
    const key = expense.category_id ?? 'uncategorized'
    categoryTotals.set(key, (categoryTotals.get(key) ?? 0) + Number(expense.amount))
  }
  const rows = Array.from(categoryTotals, ([id, amount]) => ({
    id,
    amount,
    name: categories.find(category => category.id === id)?.name ?? 'Uncategorized',
    color: categories.find(category => category.id === id)?.color ?? '#7a857c',
  })).sort((a, b) => b.amount - a.amount)
  const change = previousYearTotal > 0 ? ((total - previousYearTotal) / previousYearTotal) * 100 : null

  return <section className="annual-summary" aria-labelledby="annual-summary-title">
    <div className="annual-summary-heading"><div><p className="eyebrow">YEAR IN REVIEW</p><h2 id="annual-summary-title">Your {year} spending</h2><p>Household totals compared with {year - 1}.</p></div><span className="annual-total">{currency(total)}</span></div>
    <div className="annual-comparison">
      <span>{year - 1} total <strong>{currency(previousYearTotal)}</strong></span>
      {change === null ? <small>No previous-year expenses to compare.</small> : <strong className={change > 0 ? 'annual-change increase' : 'annual-change decrease'}>{change > 0 ? '+' : ''}{change.toFixed(1)}% {change > 0 ? 'more' : 'less'} than {year - 1}</strong>}
    </div>
    <div className="annual-category-list" aria-label="Spending by category">
      {rows.length ? rows.map(row => {
        const percent = total ? Math.round(row.amount / total * 100) : 0
        return <div className="annual-category-row" key={row.id}><div className="annual-category-label"><span><i style={{ backgroundColor: row.color }} />{row.name}</span><strong>{currency(row.amount)}</strong></div><div className="annual-category-track" role="progressbar" aria-label={`${row.name} share of annual expenses`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: `${percent}%`, backgroundColor: row.color }} /></div></div>
      }) : <p className="feature-empty">No expenses recorded for {year} yet.</p>}
    </div>
  </section>
}
