import { dailyDoses, localDate } from './dailyDoses.js'
import { shiftDate, schedule } from './calendarModel.js'
import { archived, progress } from './activity.js'

export function nextDoses(plans, reports, now) {
  const today = localDate(now)
  const candidates = []
  for (const plan of plans) {
    if (archived(plan, today)) continue
    const start = plan.startDate > today ? new Date(plan.startDate + 'T12:00') : now
    const logged = reports.filter(row => row.treatmentId === plan.id && row.date >= today)
    // Include the same weekday next week after today's last dose.
    for (let i = 0; i <= (plan.cycle === 'alternate' ? 14 : 7) * (logged.length + 1); i++) {
      const day = shiftDate(start, i)
      if (plan.endDate && localDate(day) > plan.endDate) break
      const row = dailyDoses([plan], logged, now, day).find(dose => dose.type === 'upcoming')
      if (row) {
        candidates.push({ ...row, at: new Date(row.date + 'T' + row.time).getTime() })
        break
      }
    }
  }
  const earliest = Math.min(...candidates.map(row => row.at))
  return candidates.filter(row => row.at === earliest)
}

export function remaining(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':')
}

export function renewals(plans, now) {
  const today = localDate(now)
  return plans.flatMap(item => {
    const { expiry, advance } = item.renewal ?? {}
    if (!expiry || archived(item,today) || expiry > localDate(shiftDate(now, advance))) return []
    const expired = expiry < today
    return [{ type:'renewal', item, expired, key:JSON.stringify(['renewal',item.id,expiry,expired]) }]
  })
}

export function weekSummary(plans, reports, now) {
  const dates = Array.from({ length:7 }, (_, i) => shiftDate(now, i-6))
  const days = schedule(plans, reports, now, dates).map(({day,rows}) => {
    const due = rows.filter(row => row.type !== 'upcoming')
    return { day, ...progress(due), skipped:due.filter(row => row.type === 'skipped').length }
  })
  const sum = field => days.reduce((n, day) => n + day[field], 0)
  const taken = sum('taken'), total = sum('total'), skipped = sum('skipped')
  return { days, taken, total, skipped, pending:total-taken-skipped,
    percent:total ? Math.round(100*taken/total) : null }
}
