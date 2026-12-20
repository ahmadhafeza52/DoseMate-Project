import { dailyDoses, localDate } from './dailyDoses.js'

export function shiftDate(date, offset) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, 12)
}

export function monthDates(date) {
  const count = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  return Array.from({ length: count }, (_, index) => shiftDate(date, 1 - date.getDate() + index))
}

export function schedule(treatments, reports, now, dates) {
  const grouped = new Map()
  for (const report of reports) {
    if (!grouped.has(report.date)) grouped.set(report.date, [])
    grouped.get(report.date).push(report)
  }
  return dates.map(day => {
    const key = localDate(day)
    const rows = dailyDoses(treatments, grouped.get(key) ?? [], now, day)
    return { day, key, rows, states: [...new Set(rows.map(row => row.type))] }
  })
}

export function trendPeriods(now, monthly) {
  const start = shiftDate(now, -now.getDay())
  return Array.from({ length: 6 }, (_, index) => {
    const offset = index - 5
    const from = monthly ? new Date(now.getFullYear(), now.getMonth() + offset, 1, 12) : shiftDate(start, offset * 7)
    const end = monthly ? new Date(from.getFullYear(), from.getMonth() + 1, 0, 12) : shiftDate(from, 6)
    return { date: from, from: localDate(from), to: localDate(index === 5 ? now : end) }
  })
}
