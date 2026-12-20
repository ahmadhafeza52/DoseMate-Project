export const cycles = { weekly:'ימים בשבוע', two:'כל יומיים', three:'כל שלושה ימים', alternate:'שבוע כן ושבוע לא' }
export const cues = { before:'לפני אוכל', after:'אחרי אוכל', water:'עם מים', night:'לפני השינה' }
export const weekdays = ['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳']
export const dayNumber = date => Date.parse(date+'T00:00:00Z')/86400000

// Offsets from the first local calendar date, independent of daylight saving.
export function pattern(item) {
  const anchor = dayNumber(item.startDate)
  const period = { two:2, three:3, alternate:14 }[item.cycle] || 7
  if (period < 7) return {anchor,period,offsets:[0]}
  const first = new Date(anchor*86400000).getUTCDay()
  const offsets = weekdays.flatMap((day,i) => item.weekdays.includes(day) ? [(i-first+7)%7] : [])
  return {anchor,period,offsets}
}

export function scheduled(rule,day) {
  return day >= rule.anchor && rule.offsets.includes((day-rule.anchor)%rule.period)
}

export function countDays({anchor,period,offsets},start,end) {
  return offsets.reduce((sum,offset) => {
    const first = anchor + offset
    return sum + Math.floor((end-first)/period) - Math.floor((start-1-first)/period)
  },0)
}

export function validSchedule(item) {
  return (item.cycle === undefined || typeof item.cycle === 'string' && Object.hasOwn(cycles,item.cycle)) &&
    (item.cues === undefined || (Array.isArray(item.cues) && item.cues.every(id => typeof id === 'string' && Object.hasOwn(cues,id))))
}
