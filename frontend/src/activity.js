import { normalize, stockKey } from './inventory.js'
import { localDate } from './dailyDoses.js'
import { monthDates, schedule, shiftDate } from './calendarModel.js'
import { adherence, summarizeReports } from './reportSummary.js'

export function archived(item, today) {
  return !item.active || Boolean(item.endDate && item.endDate < today)
}

export function duplicateName(plans, name, id) {
  const query = normalize(name)
  return !!query && plans.some(plan => plan.id !== id && normalize(plan.medicineName) === query)
}

export function accessExpired(row, today) {
  if (!row.until) return false
  const date = new Date(row.until + 'T12:00')
  return !Number.isFinite(date.getTime()) || localDate(date) !== row.until || row.until < today
}

export function copyPlan(item) {
  const { medicineName, instructions, doseQuantity, stockUnit, weekdays, doseTimes, startDate, endDate } = item
  return { ...(item.cycle && {cycle:item.cycle}), ...(item.cues && {cues:[...item.cues]}), medicineName, instructions, doseQuantity, stockUnit, weekdays: [...weekdays], doseTimes: [...doseTimes], startDate, endDate }
}

export function progress(rows) {
  const taken = rows.filter(row => row.type === 'done').length
  return { taken, total: rows.length, percent: rows.length ? Math.round(100 * taken / rows.length) : null }
}

// A gap with scheduled doses breaks the streak. Rest days neither count nor reset it.
export function streak(treatments, reports, todayRows, now) {
  if (todayRows.some(row => row.type === 'skipped')) return 0
  let count = todayRows.length && todayRows.every(row => row.type === 'done') ? 1 : 0
  const groups = new Map()
  const today = localDate(now)
  for (const row of reports) {
    if (row.date >= today) continue
    if (!groups.has(row.date)) groups.set(row.date, [])
    groups.get(row.date).push(row)
  }
  let to = localDate(shiftDate(now, -1))
  for (const from of [...groups.keys()].sort().reverse()) {
    const { due, taken } = adherence(treatments, groups.get(from), { from, to }, now)
    if (!due || due !== taken) break
    count++
    to = localDate(shiftDate(new Date(from + 'T12:00:00'), -1))
  }
  return count
}

export function yearActivity(year, treatments, reports, now, medicine) {
  const dates = Array.from({ length: 12 }, (_, month) => monthDates(new Date(year, month, 1))).flat()
  const items = treatments.filter(item => !medicine || medicine === item.medicineName)
  const entries = reports.filter(row => !medicine || medicine === row.medicine)
  return schedule(items, entries, now, dates).map(({ key, day, rows }) => ({
    key, day, ...progress(rows.filter(row => row.type !== 'upcoming')),
  }))
}

export function comparePeriods(treatments, reports, now, medicine, monthly) {
  const current = monthly ? new Date(now.getFullYear(), now.getMonth(), 1) : shiftDate(now, -now.getDay())
  const previous = monthly ? new Date(now.getFullYear(), now.getMonth() - 1, 1) : shiftDate(current, -7)
  const days = monthly ? Math.min(now.getDate(), shiftDate(current, -1).getDate()) : now.getDay() + 1
  return [previous, current].map(start => {
    const end = shiftDate(start, days - 1)
    end.setHours(now.getHours(), now.getMinutes(), 0, 0)
    const range = { from: localDate(start), to: localDate(end), medicine }
    const { rows } = summarizeReports(reports, range)
    return { ...range, ...adherence(treatments, rows, range, end) }
  })
}

export function buildAlerts(pending, reminders, lowStock) {
  return [
    ...pending.map(dose => ({ key: 'pending:' + dose.id, type: 'pending', dose })),
    ...reminders.map(dose => ({ key: 'reminder:' + dose.id, type: 'reminder', dose })),
    ...lowStock.map(item => ({
      key: JSON.stringify(['stock', stockKey(item), item.stock.quantity, item.stock.threshold]),
      type: 'stock', item,
    })),
  ]
}
