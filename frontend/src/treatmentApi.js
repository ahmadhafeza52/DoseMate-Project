import { accountEndpoint } from './accountApi.js'
import { isTreatment } from './treatmentStorage.js'
import { sharedInventory, stockKey } from './inventory.js'

const fields = ['medicineName', 'stockUnit', 'doseQuantity', 'instructions', 'note',
  'startDate', 'endDate', 'weekdays', 'doseTimes', 'cycle', 'cues']

function editable(plan) {
  const body = Object.fromEntries(fields.map(key => [key, plan[key]]))
  body.renewal = plan.renewal ?? null
  return body
}

function checked(item) {
  if (!isTreatment(item) || typeof item.id !== 'string' || !item.id) throw Error('Invalid treatment')
  return item
}

export function treatmentApi({ base, session, issuer, clientId, request = fetch }) {
  const account = accountEndpoint(base)
  async function call(userId, method, plan, signal) {
    if (!account || !userId || !issuer || !clientId) throw Error('Configuration')
    const token = (await session()).tokens?.idToken
    const c = token?.payload
    if (!c || c.token_use !== 'id' || c.sub !== userId || c.iss !== issuer ||
        c.aud !== clientId || !(c.exp * 1000 > Date.now())) throw Error('Session')
    const headers = { Authorization: token.toString() }
    if (plan) headers['Content-Type'] = 'application/json'
    const url = account.slice(0, -3) + '/treatments'
    const path = method === 'PUT' ? '/' + encodeURIComponent(plan.id) : ''
    const res = await request(url + path, {
      method, headers, body: plan ? JSON.stringify(editable(plan)) : undefined,
      cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer',
      signal:signal || AbortSignal.timeout(20000),
    })
    if (res.status !== (method === 'POST' ? 201 : 200)) {
      throw Object.assign(Error('Treatment request failed'), { status: res.status })
    }
    const data = await res.json()
    if (method === 'GET') return data.treatments.map(checked)
    if (method === 'PUT' && data.id !== plan.id) throw Error('Unexpected treatment')
    return checked(data)
  }
  return {
    list:(owner, signal) => call(owner, 'GET', null, signal),
    create:(owner, plan) => call(owner, 'POST', plan),
    update:(owner, plan) => call(owner, 'PUT', plan),
  }
}

// Keep pre-cloud records and device-only inventory. Never upload either at login.
export function mergePlans(local, remote) {
  const old = new Map(local.map(p => [p.id, p]))
  const ids = new Set(remote.map(p => p.id))
  const plans = remote.map(p => {
    const prev = old.get(p.id)
    const next = {...p, cloud:true}
    if (prev?.stock && stockKey(prev) === stockKey(p)) next.stock = prev.stock
    if (prev?.devicePaused) Object.assign(next, {devicePaused:true, active:false})
    return next
  })
  return sharedInventory([...local.filter(p => !p.cloud && !ids.has(p.id)), ...plans])
}
