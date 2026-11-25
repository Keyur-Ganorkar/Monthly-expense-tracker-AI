'use client'

import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

type ExpensePoint = { expense_date: string; amount: number }

type ExpenseTrendChartProps = {
  expenses: ExpensePoint[]
  month: Date
}

const monthKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
const currency = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(amount)

export function ExpenseTrendChart({ expenses, month }: ExpenseTrendChartProps) {
  const data = useMemo(() => {
    const year = month.getFullYear()
    const monthIndex = month.getMonth()
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
    const totals = new Map<string, number>()

    for (const expense of expenses) {
      totals.set(expense.expense_date, (totals.get(expense.expense_date) ?? 0) + Number(expense.amount))
    }

    return Array.from({ length: daysInMonth }, (_, index) => {
      const day = String(index + 1).padStart(2, '0')
      const date = `${monthKey(month)}-${day}`
      return { date, amount: totals.get(date) ?? 0 }
    })
  }, [expenses, month])

  const monthName = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' }).format(month)

  return (
    <section className="trend-card" aria-labelledby="trend-heading">
      <div className="trend-heading">
        <div>
          <p className="eyebrow">SPENDING PATTERN</p>
          <h2 id="trend-heading">Daily expense trend</h2>
          <p>Track how your spending adds up through {monthName}.</p>
        </div>
        <span className="trend-key"><span aria-hidden="true" />Daily total</span>
      </div>
      <div className="trend-chart" role="img" aria-label={`Line chart showing daily expense totals for ${monthName}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 5" />
            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              tickMargin={9}
              interval="preserveStartEnd"
              minTickGap={25}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }}
              tickFormatter={(value: string) => String(Number(value.slice(-2)))}
            />
            <YAxis
              width={42}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--muted-foreground)', fontSize: 9 }}
              tickFormatter={(value: number) => new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(value)}
            />
            <Tooltip
              cursor={{ stroke: 'var(--border)', strokeDasharray: '4 4' }}
              labelFormatter={(value) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(new Date(`${String(value)}T00:00:00`))}
              formatter={(value) => [currency(Number(value)), 'Spent']}
              contentStyle={{ border: '1px solid var(--border)', borderRadius: 10, background: 'var(--card)', color: 'var(--foreground)', fontSize: 12 }}
            />
            <Line type="monotone" dataKey="amount" stroke="var(--chart-1)" strokeWidth={2.5} dot={false} activeDot={{ r: 4, fill: 'var(--chart-1)', stroke: 'var(--card)', strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
