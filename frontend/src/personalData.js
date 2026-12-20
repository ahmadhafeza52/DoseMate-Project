import { isTreatment } from './treatmentStorage.js'

const encoder = new TextEncoder()
const header = encoder.encode('DoseMate-1')
const isPositive = n => Number.isFinite(n) && n > 0
const validDate = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value)
const validTime = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

function validPlan(plan) {
  return isTreatment(plan) && isPositive(plan.doseQuantity) && validDate(plan.startDate) &&
    (!plan.endDate || validDate(plan.endDate) && plan.endDate >= plan.startDate) &&
    (!plan.renewal || validDate(plan.renewal.expiry)) && plan.doseTimes.every(validTime) &&
    (!plan.stock || ['quantity','threshold'].every(key => Number.isFinite(plan.stock[key]) && plan.stock[key] >= 0))
}

function validReport(row) {
  return ['done','skipped'].includes(row?.type) &&
    ['id','medicine','unit','status','reportedAt'].every(key => typeof row[key] === 'string') &&
    (typeof row.treatmentId === 'string' || Number.isSafeInteger(row.treatmentId)) &&
    validTime(row.time) && validDate(row.date) && isPositive(row.quantity) &&
    Number.isFinite(Date.parse(row.reportedAt)) &&
    ['reason','note'].every(key => row[key] === undefined || typeof row[key] === 'string') &&
    (row.deducted === undefined || Number.isFinite(row.deducted) && row.deducted >= 0)
}

function collection(rows, check) {
  return Array.isArray(rows) && rows.every(check) && new Set(rows.map(row => row.id)).size === rows.length
}

function validate({ treatments, reports = [], lead = 15, readAlerts = [], dismissed = [] }) {
  if (!collection(treatments,validPlan) || !collection(reports,validReport) ||
      ![0,5,15,30,60].includes(lead) ||
      !Array.isArray(dismissed) || !dismissed.every(key => typeof key === 'string') ||
      !Array.isArray(readAlerts) || !readAlerts.every(key => typeof key === 'string')) throw Error('Invalid backup data')
  return { treatments, reports, lead, readAlerts, dismissed, selectedId:null }
}

async function derive(password, salt) {
  if (password.length < 12) throw Error('Passphrase too short')
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:600000, hash:'SHA-256' },
    material, { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt'])
}

// Binary format: version header, random salt, nonce, then authenticated ciphertext.
export async function encryptBackup(snapshot, password) {
  const data = encoder.encode(JSON.stringify(validate(snapshot)))
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await derive(password,salt)
  const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM', iv, additionalData:header }, key, data)
  return new Blob([header,salt,iv,encrypted],{type:'application/octet-stream'})
}

export async function decryptBackup(file, password) {
  if (file.size > 16*1024*1024) throw Error('File too large')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const start = header.length
  if (!header.every((value,i) => value === bytes[i])) throw Error('Unknown version')
  const key = await derive(password,bytes.slice(start,start+16))
  const raw = await crypto.subtle.decrypt({ name:'AES-GCM', iv:bytes.slice(start+16,start+28),
    additionalData:header }, key, bytes.slice(start+28))
  return validate(JSON.parse(new TextDecoder().decode(raw)))
}
