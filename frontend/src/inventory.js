import { pattern, scheduled, dayNumber } from './recurrence.js'

export function stockStatus(stock) {
  if (!stock) return 'unknown'
  if (stock.quantity === 0) return 'empty'
  return stock.quantity <= stock.threshold ? 'low' : 'ok'
}

export function needsRestock(item) {
  return item.active && ['low', 'empty'].includes(stockStatus(item.stock))
}

export function coverage(item) {
  if (!item.active || !item.stock || !item.weekdays.length || item.doseQuantity <= 0) return null
  const days = item.stock.quantity / (item.doseQuantity * item.doseTimes.length)
  return Number.isFinite(days) ? Math.floor(Number(days.toPrecision(15))) : null
}

export const normalize = value => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
export const stockKey = item => JSON.stringify([normalize(item.medicineName),normalize(item.stockUnit)])

export function suggestions(plans, query, remote = []) {
  const q = normalize(query)
  if (!q) return []
  const matches = new Map()
  for (const name of [...plans.map(plan => plan.medicineName), ...remote]) {
    const key = normalize(name)
    if (key.includes(q) && !matches.has(key)) matches.set(key, name.trim())
  }
  return [...matches.values()].sort((a,b) => Number(normalize(b).startsWith(q))-Number(normalize(a).startsWith(q))).slice(0,8)
}

function groups(plans) {
  const result = new Map()
  for (const plan of plans) {
    const key = stockKey(plan)
    if (!result.has(key)) result.set(key, [])
    result.get(key).push(plan)
  }
  return [...result.values()]
}

// Older records held independent counts. A shared version represents one balance, even after JSON serialization.
export function sharedInventory(plans) {
  const balances = new Map()
  for (const group of groups(plans)) {
    const stocks = new Map()
    for (const {stock,id} of group) if (stock) stocks.set(stock.version ?? id,stock)
    if (!stocks.size) continue
    const values = [...stocks.values()]
    const balance = values.length === 1 && (values[0].version || group.length === 1) ? values[0] : {
      quantity:Number(values.reduce((total,s) => total+s.quantity,0).toPrecision(15)),
      threshold:Math.max(...values.map(s => s.threshold)),
      version:crypto.randomUUID(),
    }
    balances.set(stockKey(group[0]),balance)
  }
  return plans.map(plan => {
    const stock = balances.get(stockKey(plan))
    return stock === plan.stock ? plan : {...plan,stock}
  })
}

export function updateStock(plans, id, stock) {
  const target = plans.find(plan => plan.id === id)
  if (!target) return plans
  const key = stockKey(target)
  return plans.map(plan => stockKey(plan) === key ? {...plan,stock} : plan)
}

export function inventoryGroups(plans, today) {
  return groups(sharedInventory(plans)).map(group => {
    const active = group.filter(p => p.active && (!p.endDate || p.endDate >= today))
    return {...(active[0] ?? group[0]),active:!!active.length,plans:active}
  })
}

export function weekDemand(group, reports, today) {
  const first = dayNumber(today)
  const reported = new Set(reports.map(row => row.id))
  let total = 0
  for (const plan of group.plans) {
    const rule = pattern(plan)
    for (let day=first; day<first+7; day++) {
      if (!scheduled(rule,day) || (plan.endDate && day>dayNumber(plan.endDate))) continue
      const date = new Date(day*86400000).toISOString().slice(0,10)
      for (const time of plan.doseTimes) {
        if (!reported.has(JSON.stringify([date,plan.id,time]))) total+=plan.doseQuantity
      }
    }
  }
  return Number(total.toPrecision(15))
}

export function conflicts(plans, next, today) {
  const rule = pattern(next)
  return plans.some(plan => {
    if (!plan.active || plan.id===next.id || stockKey(plan)!==stockKey(next) ||
        !plan.doseTimes.some(time => next.doseTimes.includes(time))) return false
    const other = pattern(plan)
    const start = Math.max(rule.anchor,other.anchor,dayNumber(today))
    // Every supported period divides 42, so one full cycle covers any overlap.
    const end = Math.min(start+41,...[plan.endDate,next.endDate].filter(Boolean).map(dayNumber))
    for (let day=start;day<=end;day++) if (scheduled(rule,day) && scheduled(other,day)) return true
    return false
  })
}
