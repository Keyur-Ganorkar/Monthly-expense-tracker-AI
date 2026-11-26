import assert from 'node:assert/strict'
import test from 'node:test'
import { getBillNotification, getBudgetNotification, isCurrentBudgetMonth } from './financial-alerts.ts'

const budget = (overrides = {}) => ({
  label: 'Food',
  amount: 1000,
  spent: 790,
  percent: 79,
  reached: false,
  exceeded: false,
  ...overrides,
})

const bill = (overrides = {}) => ({
  title: 'Rent',
  amount: 12000,
  next_due: '2026-11-26',
  active: true,
  ...overrides,
})

test('budget alerts stay quiet below 80 percent and for invalid limits', () => {
  assert.equal(getBudgetNotification(budget({ percent: 79 })), null)
  assert.equal(getBudgetNotification(budget({ amount: 0, percent: 100, reached: true })), null)
})

test('budget warning starts at 80 percent and reports the remaining amount', () => {
  assert.deepEqual(getBudgetNotification(budget({ spent: 800, percent: 80 })), {
    title: 'Budget nearly reached',
    body: 'Food: ₹800.00 spent of ₹1,000.00. ₹200.00 remaining before the limit.',
  })
})

test('exactly the limit is distinct from spending over the limit', () => {
  assert.equal(getBudgetNotification(budget({ spent: 1000, percent: 100, reached: true })).title, 'Budget limit reached')
  assert.equal(getBudgetNotification(budget({ spent: 1250, percent: 100, reached: true, exceeded: true })).title, 'Budget exceeded')
})

test('budget alerts only run for the selected current month', () => {
  assert.equal(isCurrentBudgetMonth(new Date(2026, 10, 1), new Date(2026, 10, 26)), true)
  assert.equal(isCurrentBudgetMonth(new Date(2025, 10, 1), new Date(2026, 10, 26)), false)
})

test('bill reminders include due today, tomorrow, and three days away', () => {
  const today = new Date(2026, 10, 26)
  assert.equal(getBillNotification(bill(), today).title, 'Bill due today')
  assert.match(getBillNotification(bill({ next_due: '2026-11-27' }), today).body, /due tomorrow/)
  assert.match(getBillNotification(bill({ next_due: '2026-11-29' }), today).body, /due in 3 days/)
})

test('bill reminders exclude past, distant, inactive, and invalid dates', () => {
  const today = new Date(2026, 10, 26)
  assert.equal(getBillNotification(bill({ next_due: '2026-11-25' }), today), null)
  assert.equal(getBillNotification(bill({ next_due: '2026-11-30' }), today), null)
  assert.equal(getBillNotification(bill({ active: false }), today), null)
  assert.equal(getBillNotification(bill({ next_due: '2026-02-29' }), today), null)
  assert.equal(getBillNotification(bill({ next_due: 'not-a-date' }), today), null)
})

test('previous-year bill dates still use the intended date boundary', () => {
  const today = new Date(2025, 10, 26)
  assert.equal(getBillNotification(bill({ next_due: '2025-11-29' }), today).title, 'Upcoming bill')
})
