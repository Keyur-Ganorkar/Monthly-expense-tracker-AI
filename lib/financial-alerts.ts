export type BudgetAlertInput = {
  label: string
  amount: number
  spent: number
  percent: number
  reached: boolean
  exceeded: boolean
}

export type BillAlertInput = {
  title: string
  amount: number
  next_due: string
  active: boolean
}

export type NotificationContent = { title: string; body: string }

export function isCurrentBudgetMonth(month: Date, today: Date): boolean {
  return month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth()
}

export function getBudgetNotification(budget: BudgetAlertInput): NotificationContent | null {
  if (!Number.isFinite(budget.amount) || budget.amount <= 0 || budget.percent < 80) return null

  const amountLabel = `${currency(budget.spent)} spent of ${currency(budget.amount)}`
  if (budget.exceeded) {
    return {
      title: 'Budget exceeded',
      body: `${budget.label}: ${amountLabel}. You’re over by ${currency(budget.spent - budget.amount)}.`,
    }
  }
  if (budget.reached) {
    return {
      title: 'Budget limit reached',
      body: `${budget.label}: the full ${currency(budget.amount)} limit has been spent.`,
    }
  }
  return {
    title: 'Budget nearly reached',
    body: `${budget.label}: ${amountLabel}. ${currency(budget.amount - budget.spent)} remaining before the limit.`,
  }
}

export function getBillNotification(bill: BillAlertInput, today: Date): NotificationContent | null {
  if (!bill.active || !Number.isFinite(bill.amount) || bill.amount <= 0) return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bill.next_due)
  if (!match) return null

  const [, yearText, monthText, dayText] = match
  const year = Number(yearText)
  const month = Number(monthText)
  const day = Number(dayText)
  const dueUtc = Date.UTC(year, month - 1, day)
  const dueDate = new Date(dueUtc)
  if (dueDate.getUTCFullYear() !== year || dueDate.getUTCMonth() !== month - 1 || dueDate.getUTCDate() !== day) return null

  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  const daysUntilDue = Math.round((dueUtc - todayUtc) / 86_400_000)
  if (daysUntilDue < 0 || daysUntilDue > 3) return null

  const dueLabel = daysUntilDue === 0 ? 'is due today' : daysUntilDue === 1 ? 'is due tomorrow' : `is due in ${daysUntilDue} days`
  return {
    title: daysUntilDue === 0 ? 'Bill due today' : 'Upcoming bill',
    body: `${bill.title} ${dueLabel} (${currency(bill.amount)}).`,
  }
}

function currency(amount: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount)
}
