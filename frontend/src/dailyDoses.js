import { stockKey, updateStock } from './inventory.js'
import { pattern, scheduled, dayNumber, weekdays as weekdayNames } from './recurrence.js'
export { weekdayNames }
const pad = n => String(n).padStart(2, '0')

export function localDate(now) {
  return [now.getFullYear(), pad(now.getMonth() + 1), pad(now.getDate())].join('-')
}

export function withTimeMarker(rows, now, today) {
  if (!today) return rows
  const time = pad(now.getHours()) + ':' + pad(now.getMinutes())
  const index = rows.findIndex(row => row.time > time)
  const result = rows.slice()
  result.splice(index < 0 ? rows.length : index, 0, { marker:true, time })
  return result
}

export function dailyDoses(treatments, reports, now, day = now) {
  const date = localDate(day)
  const today = localDate(now)
  const clock = pad(now.getHours()) + ':' + pad(now.getMinutes())
  const rows = reports.filter(report => report.date === date)
  const reported = new Set(rows.map(row => row.id))
  for (const item of treatments) {
    if (!item.active || date < item.startDate || (item.endDate && date > item.endDate) ||
        !scheduled(pattern(item), dayNumber(date))) continue
    for (const time of new Set(item.doseTimes)) {
      const id = JSON.stringify([date, item.id, time])
      if (reported.has(id)) continue
      const future = date > today || (date === today && time > clock)
      rows.push({
        id, date, time, treatmentId: item.id, medicine: item.medicineName,
        quantity: item.doseQuantity, unit: item.stockUnit, cues:item.cues ?? [],
        type: future ? 'upcoming' : 'pending',
        status: date > today ? 'עתידי' : future ? 'בהמשך היום' : 'טרם דווח',
      })
    }
  }
  return rows.sort((a, b) => a.time.localeCompare(b.time))
}

export function remindersFor(treatments, reports, now, minutes) {
  if (!minutes) return []
  const limit = new Date(now.getTime() + minutes * 60000)
  const dates = [now]
  if (localDate(limit) !== localDate(now)) dates.push(new Date(limit.getFullYear(), limit.getMonth(), limit.getDate()))
  return dates.flatMap(day => dailyDoses(treatments, reports, day)).filter(row => {
    const time = new Date(row.date + 'T' + row.time)
    return !row.reportedAt && time > now && time <= limit
  })
}

export function recordDose(treatments, reports, id, now, type = 'done', reason = '', editing = false, note = '') {
  const previous = reports.find(row => row.id === id)
  if (Boolean(previous) !== editing || !['done', 'skipped', 'undo'].includes(type)) return null
  let day = now
  if (!previous) {
    try { day = new Date(JSON.parse(id)[0] + 'T12:00') } catch { return null }
    if (!Number.isFinite(day.getTime())) return null
  }
  const dose = previous ?? dailyDoses(treatments, reports, now, day).find(row => row.id === id)
  if (!previous && (dose?.type !== 'pending' || type === 'undo')) return null
  if (type === 'skipped' && !reason.trim()) return null
  let deducted = 0
  let stockVersion
  let updated = treatments
  const item = treatments.find(plan => plan.id === dose.treatmentId)
  if (previous?.type !== type && item?.stock &&
      stockKey(item) === stockKey({medicineName:dose.medicine,stockUnit:dose.unit}) &&
      (!previous || previous.stockVersion === item.stock.version)) {
    stockVersion = item.stock.version
    const restore = previous?.type === 'done' ? previous.deducted ?? 0 : 0
    const available = item.stock.quantity + restore
    deducted = type === 'done' ? Math.min(available, dose.quantity) : 0
    const quantity = Number((available - deducted).toPrecision(15))
    updated = updateStock(treatments,item.id,{...item.stock,quantity})
  }
  const remaining = reports.filter(row => row.id !== id)
  if (type === 'undo') return { treatments: updated, reports: remaining }
  const report = {
    ...dose, type, note: note.trim(), reason: type === 'skipped' ? reason.trim() : '',
    ...(previous?.type === type ? {} : { deducted, stockVersion, reportedAt: now.toISOString() }),
    status: type === 'done' ? 'נלקחה' : 'דילוג',
  }
  return { treatments: updated, reports: [report, ...remaining] }
}
