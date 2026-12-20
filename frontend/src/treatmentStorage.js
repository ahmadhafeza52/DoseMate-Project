import { sharedInventory } from './inventory.js'

export function cleanSnapshot(snapshot) {
  const keep = item => item.id !== 'example' && !['תרופה לדוגמה','תרופה א׳','תרופה ב׳'].includes(item.medicineName)
  const treatments = sharedInventory(snapshot.treatments.filter(keep))
  const reports = (snapshot.reports ?? []).filter(row => keep({id:row.treatmentId,medicineName:row.medicine}))
  return {...snapshot,treatments,reports,selectedId:treatments.some(item => item.id===snapshot.selectedId) ? snapshot.selectedId : null}
}

import { validSchedule } from './recurrence.js'

export function isTreatment(item) {
  return item && validSchedule(item) && (typeof item.id === 'string' || Number.isSafeInteger(item.id)) &&
    typeof item.active === 'boolean' && Number.isFinite(item.doseQuantity) &&
    (item.renewal === undefined || (typeof item.renewal?.expiry === 'string' &&
      [1,3,7,14,30].includes(item.renewal.advance))) &&
    (item.note === undefined || typeof item.note === 'string') &&
    ['medicineName', 'instructions', 'stockUnit', 'startDate', 'endDate']
      .every(key => typeof item[key] === 'string') &&
    [item.weekdays, item.doseTimes].every(list =>
      Array.isArray(list) && list.every(value => typeof value === 'string')
    ) && item.doseTimes.length > 0
}

export function loadTreatments(key) {
  const empty = { treatments: [], selectedId: null }
  if (!key) return empty
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return empty
    const { treatments, selectedId, reports = [], lead = 15, readAlerts, dismissed = [] } = JSON.parse(raw)
    if (Array.isArray(treatments) && treatments.every(isTreatment)) {
      return cleanSnapshot({ treatments, selectedId, lead: [0, 5, 15, 30, 60].includes(lead) ? lead : 15,
        dismissed: Array.isArray(dismissed) ? dismissed.filter(key => typeof key === 'string') : [],
        readAlerts: Array.isArray(readAlerts) ? readAlerts.filter(key => typeof key === 'string') : [],
        reports: Array.isArray(reports) ? reports.filter(row =>
        ['done', 'skipped'].includes(row?.type) && ['date', 'time', 'id', 'medicine', 'unit', 'reportedAt']
          .every(key => typeof row[key] === 'string') &&
          (row.reason === undefined || typeof row.reason === 'string') &&
          (row.note === undefined || typeof row.note === 'string') &&
          (row.deducted === undefined || (Number.isFinite(row.deducted) && row.deducted >= 0)) &&
          Number.isFinite(row.quantity) && Number.isFinite(Date.parse(row.reportedAt))
      ) : [] })
    }
  } catch {
    // Storage may be blocked or contain malformed JSON.
  }
  return { ...empty, storageError: true }
}

export function saveTreatments(key, snapshot) {
  if (!key) return true
  try {
    // Retain retired fields locally without loading them into the UI or backups.
    const previous = JSON.parse(localStorage.getItem(key) || '{}')
    const { metrics, emergency } = previous
    localStorage.setItem(key, JSON.stringify({ ...snapshot, metrics, emergency }))
    return true
  } catch {
    return false
  }
}
