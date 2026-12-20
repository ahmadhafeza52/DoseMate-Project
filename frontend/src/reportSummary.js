import { pattern, scheduled, countDays } from './recurrence.js'
import { localDate } from './dailyDoses.js'
import { schedule, shiftDate } from './calendarModel.js'

export function historyRows(treatments, reports, { from, to, medicine }, now) {
  const today = localDate(now)
  const end = new Date((to && to < today ? to : today) + 'T12:00')
  const plans = treatments.filter(item => item.active && (!medicine || item.medicineName === medicine))
  const start = plans.reduce((date,item) => item.startDate < date ? item.startDate : date, today)
  const first = from && from > start ? from : start
  const dates = []
  let day = end
  while (localDate(day) >= first && dates.length < 366) {
    dates.push(day)
    day = shiftDate(day,-1)
  }
  const pending = schedule(plans,reports,now,dates).flatMap(entry => entry.rows.filter(row => row.type === 'pending'))
  const rows = [...reports, ...pending].sort((a,b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time))
  return { rows, limited:localDate(day) >= first }
}

const utcDay = date => Date.parse(date + 'T00:00:00Z') / 86400000

// Count complete cycles arithmetically so open-ended plans do not require a row per day.
export function adherence(treatments, rows, filters, now) {
  const today = localDate(now)
  const clock = now.toTimeString().slice(0, 5)
  const plans = new Map()
  let due = 0
  for (const item of treatments) {
    if (!item.active || (filters.medicine && item.medicineName !== filters.medicine)) continue
    const start = Math.max(utcDay(item.startDate), utcDay(filters.from || item.startDate))
    const end = Math.min(utcDay(today), utcDay(filters.to || today), utcDay(item.endDate || today))
    if (!(end >= start)) continue
    const times = new Set(item.doseTimes)
    const rule = pattern(item)
    due += countDays(rule,start,end)*times.size
    if (end === utcDay(today) && scheduled(rule,end)) {
      due -= [...times].filter(time => time > clock).length
    }
    plans.set(item.id, { start, end, times, rule })
  }
  let taken = 0
  for (const row of rows) {
    if (row.date > today || (row.date === today && row.time > clock)) continue
    const plan = plans.get(row.treatmentId)
    const day = utcDay(row.date)
    if (!plan || day < plan.start || day > plan.end || !plan.times.has(row.time) ||
        !scheduled(plan.rule,day)) due++
    if (row.type === 'done') taken++
  }
  return { taken, due, percent: due ? Math.round(taken * 100 / due) : null }
}

export function summarizeReports(reports, { from, to, medicine }) {
  const rows = reports.filter(row =>
    (!from || row.date >= from) && (!to || row.date <= to) &&
    (!medicine || row.medicine === medicine)
  ).sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))

  const counts = new Map()
  for (const row of rows) {
    counts.set(row.medicine, (counts.get(row.medicine) ?? 0) + 1)
  }
  return {
    rows,
    days: new Set(rows.map(row => row.date)).size,
    breakdown: [...counts].sort((a, b) => b[1] - a[1]),
  }
}
