import { test } from 'node:test'
import assert from 'node:assert/strict'
import { exampleTreatment } from '../test/exampleTreatment.js'
import { rolesFor } from './adminModel.js'
import { withTimeMarker } from './dailyDoses.js'

test('only account group membership enables administration', () => {
  assert.deepEqual(rolesFor(['Admin']), {admin:true})
  assert.deepEqual(rolesFor(undefined), {admin:false})
  assert.deepEqual(rolesFor(['other']), {admin:false})
})

test('time marker is only inserted for today after doses due this minute', () => {
  const rows = [{time:'08:30'},{time:'08:31'}]
  const clock = new Date(2026,11,17,8,30)
  assert.deepEqual(withTimeMarker(rows,clock,true)[1],{ marker:true,time:'08:30' })
  assert.equal(withTimeMarker(rows,clock,false),rows)
  assert.equal(rows.length,2)
})
import { duplicateName, accessExpired } from './activity.js'

test('duplicate warning ignores case and spacing, excludes the current treatment', () => {
  const plans = [{ id:1, medicineName:'Demo Name' }]
  assert.ok(duplicateName(plans,' DEMO   name '))
  assert.equal(duplicateName(plans,'Demo Name',1),false)
  assert.equal(duplicateName(plans,'Demo'),false)
})

test('companion access includes the final day and rejects invalid expiry dates', () => {
  const row = { until:'2026-12-17' }
  assert.equal(accessExpired(row,'2026-12-17'),false)
  assert.equal(accessExpired(row,'2026-12-18'),true)
  assert.equal(accessExpired({},'2026-12-18'),false)
  assert.equal(accessExpired({until:'2027-02-30'},'2026-12-18'),true)
})
import { nextDoses, remaining, renewals, weekSummary } from './highlights.js'
import { archived, buildAlerts, comparePeriods, copyPlan, progress, streak, yearActivity } from './activity.js'
import { monthDates, schedule, trendPeriods } from './calendarModel.js'
import { dailyDoses, recordDose, remindersFor } from './dailyDoses.js'
import { adherence, summarizeReports, historyRows } from './reportSummary.js'
import { reportXml } from './reportExport.js'
import { loadTreatments, saveTreatments } from './treatmentStorage.js'
import { encryptBackup, decryptBackup } from './personalData.js'

const now = new Date(2026, 11, 17, 10)
const items = [{ ...exampleTreatment, stock: { quantity: 0.5, threshold: 1, version: 'initial' } }]
const [morning, evening] = dailyDoses(items, [], now)
test('recurring plans agree across calendar, next dose and adherence', () => {
  const end = new Date(2026,11,31,23)
  for (const [cycle,count] of [['two',8],['three',6],['alternate',4]]) {
    const plan = {...exampleTreatment, cycle, cues:['water']}
    const days = schedule([plan],[],end,monthDates(end)).filter(day => day.rows.length)
    assert.equal(days.length,count)
    assert.equal(adherence([plan],[],{},end).due,count*2)
    assert.deepEqual(days[0].rows[0].cues,plan.cues)
    if (cycle === 'alternate') {
      assert.equal(nextDoses([plan],[],new Date(2026,11,22,21))[0].date,'2026-12-31')
    }
  }
})

const taken = recordDose(items, [], morning.id, now)
const skipped = recordDose(items, [], morning.id, now, 'skipped', 'demo')

test('retired data stays local across writes without entering the active snapshot', () => {
  const legacy = { treatments:[], metrics:[{}], emergency:{name:'demo'} }
  const original = globalThis.localStorage
  let raw = JSON.stringify(legacy)
  globalThis.localStorage = {getItem:() => raw, setItem:(_,value) => {raw=value}}
  try {
    const state = loadTreatments('demo')
    assert.ok(!('metrics' in state) && !('emergency' in state))
    assert.ok(saveTreatments('demo',state))
    assert.deepEqual(JSON.parse(raw).metrics,legacy.metrics)
    assert.deepEqual(JSON.parse(raw).emergency,legacy.emergency)
  } finally { globalThis.localStorage = original }
})

test('encrypted backup round trip rejects wrong password, tampering and invalid data', async () => {
  const password = 'test-only-separate-passphrase'
  const metrics = [{ id:'sample', date:morning.date, time:'08:00', type:'weight', value:75 }]
  const file = await encryptBackup({ ...taken, metrics },password)
  assert.ok(!(await file.text()).includes(exampleTreatment.medicineName))
  const restored = await decryptBackup(file,password)
  assert.ok(!('metrics' in restored))
  assert.deepEqual(restored.reports,taken.reports)
  assert.deepEqual(restored.treatments,taken.treatments)
  await assert.rejects(decryptBackup(file,password+'!'))
  const bytes = new Uint8Array(await file.arrayBuffer())
  bytes[bytes.length-1] ^= 1
  await assert.rejects(decryptBackup(new Blob([bytes]),password))
  await assert.rejects(encryptBackup({ ...taken, reports:[{}] },password))
})

test('next dose crosses rest days, honors the end date and groups simultaneous doses', () => {
  assert.equal(nextDoses(items, [], now)[0].time, '20:00')
  const night = new Date(2026,11,17,20)
  assert.equal(nextDoses(items, [], night)[0].date, '2026-12-20')
  assert.equal(nextDoses(items, [], new Date(2026,11,31,21)).length, 0)
  assert.equal(nextDoses([...items,{...exampleTreatment,id:'copy'}],[],now).length, 2)
  assert.equal(remaining(3600001), '01:00:01')
  assert.equal(remaining(-500), '00:00:00')
})

test('renewal alerts start on the configured day and change identity after expiry', () => {
  const plan = { ...exampleTreatment, renewal:{ expiry:'2026-12-24', advance:7 } }
  assert.equal(renewals([plan],new Date(2026,11,16)).length, 0)
  assert.notEqual(renewals([plan],now)[0].key, renewals([plan],new Date(2026,11,25))[0].key)
  assert.equal(renewals([{ ...plan, active:false }],now).length, 0)
  assert.equal(copyPlan(plan).renewal, undefined)
})

test('weekly recap excludes future doses and separates skipped and unreported doses', () => {
  const week = weekSummary(items, taken.reports, now)
  assert.equal(week.days.length, 7)
  assert.equal(week.percent, 100)
  assert.equal(weekSummary(items, skipped.reports, now).skipped, 1)
  assert.equal(weekSummary(items, [], now).pending, 1)
  assert.equal(weekSummary([], [], now).percent, null)
})

test('historical journal rejects future doses and applies past stock changes once', () => {
  const later = new Date(2026, 11, 18, 10)
  const result = recordDose(items, [], morning.id, later)
  assert.equal(result.treatments[0].stock.quantity, 0)
  assert.equal(recordDose(result.treatments, result.reports, morning.id, later), null)
  assert.equal(recordDose(items, [], morning.id, new Date(2026, 11, 16)), null)
})

test('history retains reports and shows only elapsed unreported doses in range', () => {
  const filters = { from: morning.date, to: morning.date }
  assert.deepEqual(historyRows(items, [], filters, now).rows, [morning])
  const detail = historyRows(items, taken.reports, filters, new Date(2026,11,18))
  assert.equal(detail.rows.length, 2)
  assert.equal(detail.rows.filter(row => row.type === 'pending').length, 1)
  assert.deepEqual(historyRows(items, [], { ...filters, medicine:'other' }, now).rows, [])
})

test('duplicates have independent schedules without private data or stock', () => {
  const plan = copyPlan({ ...items[0], note: 'demo' })
  assert.equal(plan.id, undefined)
  assert.equal(plan.note, undefined)
  assert.equal(plan.stock, undefined)
  assert.notEqual(plan.doseTimes, items[0].doseTimes)
  assert.deepEqual(plan.weekdays, items[0].weekdays)
})

test('archive uses inclusive end dates and manual deactivation', () => {
  assert.equal(archived(items[0], items[0].endDate), false)
  assert.equal(archived(items[0], '2027-01-01'), true)
  assert.equal(archived({ ...items[0], active: false }, morning.date), true)
})

test('daily progress includes future doses and streak respects rest days and skipped days', () => {
  const rows = dailyDoses(items, taken.reports, now)
  assert.deepEqual(progress(rows), { taken: 1, total: 2, percent: 50 })
  assert.equal(progress([]).percent, null)
  const complete = recordDose(taken.treatments, taken.reports, evening.id, new Date(2026, 11, 17, 21))
  const sunday = new Date(2026, 11, 20, 10)
  assert.equal(streak(items, complete.reports, dailyDoses(items, complete.reports, sunday), sunday), 1)
  assert.equal(streak(items, complete.reports, [], new Date(2026, 11, 21)), 0)
  assert.equal(streak(items, skipped.reports, skipped.reports, now), 0)
})

test('year map includes leap days and ignores future doses', () => {
  assert.equal(yearActivity(2028, [], [], now).length, 366)
  const days = yearActivity(2026, items, taken.reports, now)
  assert.equal(days.find(row => row.key === morning.date).percent, 100)
  assert.equal(days.at(-1).percent, null)
})

test('comparison clips unequal months and includes only elapsed hours', () => {
  const [feb, mar] = comparePeriods([], [], new Date(2027, 2, 31), '', true)
  assert.equal(feb.to, '2027-02-28')
  assert.equal(mar.to, '2027-03-28')
  assert.equal(comparePeriods(items, taken.reports, now, '', false)[1].due, 1)
})

test('alert identities distinguish reminders, pending reports and stock changes', () => {
  const alerts = buildAlerts([morning], [morning], items)
  assert.equal(new Set(alerts.map(alert => alert.key)).size, 3)
  assert.notEqual(alerts[2].key, buildAlerts([], [], taken.treatments)[0].key)
})

test('calendar groups doses without changing past reports or marking tomorrow as due', () => {
  assert.equal(monthDates(new Date(2028, 1, 20)).length, 29)
  const days = schedule(items, skipped.reports, now, monthDates(now))
  assert.equal(days.length, 31)
  assert.deepEqual(days[16].states, ['skipped', 'upcoming'])
  assert.equal(days[17].rows.length, 0)
  assert.equal(days[19].rows[0].status, 'עתידי')
  assert.deepEqual(schedule([], skipped.reports, now, [now])[0].states, ['skipped'])
})

test('weekly and monthly periods cross year boundaries and end today', () => {
  const jan = new Date(2027, 0, 1)
  const weeks = trendPeriods(jan, false)
  assert.equal(weeks.length, 6)
  assert.equal(weeks.at(-1).from, '2026-12-27')
  assert.equal(weeks.at(-1).to, '2027-01-01')
  assert.equal(trendPeriods(jan, true).at(-2).to, '2026-12-31')
})

test('editing a report note preserves the original timestamp and deduction', () => {
  const result = recordDose(taken.treatments, taken.reports, morning.id,
    new Date(2026, 11, 18), 'done', '', true, '  demo  ')
  assert.equal(result.reports[0].note, 'demo')
  assert.equal(result.reports[0].reportedAt, taken.reports[0].reportedAt)
  assert.equal(result.reports[0].deducted, 0.5)
  assert.deepEqual(result.treatments, taken.treatments)
})

test('only pending doses can be reported once, skips require a reason', () => {
  assert.equal(recordDose(items, [], evening.id, now), null)
  assert.equal(recordDose(items, [], morning.id, now, 'skipped', '  '), null)
  assert.equal(recordDose(taken.treatments, taken.reports, morning.id, now), null)
  assert.equal(skipped.treatments[0].stock.quantity, 0.5)
})

test('undo restores only the amount deducted', () => {
  const corrected = recordDose(items, skipped.reports, morning.id, now, 'done', '', true)
  assert.equal(corrected.treatments[0].stock.quantity, 0)
  assert.equal(corrected.reports.length, 1)
  assert.equal(corrected.reports[0].reason, '')
  const undone = recordDose(corrected.treatments, corrected.reports, morning.id, now, 'undo', '', true)
  assert.deepEqual(undone, { treatments: items, reports: [] })
})

test('manual replacement and legacy records do not inflate stock', () => {
  const changed = [{ ...items[0], stock: { ...items[0].stock, quantity: 8, version: 'reset' } }]
  assert.equal(recordDose(changed, taken.reports, morning.id, now, 'undo', '', true).treatments[0].stock.quantity, 8)
  const legacy = [{ ...taken.reports[0], deducted: undefined }]
  assert.equal(recordDose(taken.treatments, legacy, morning.id, now, 'undo', '', true).treatments[0].stock.quantity, 0)
})

test('reminders respect midnight, due time and preferences', () => {
  const midnight = [{ ...exampleTreatment, doseTimes: ['00:00'] }]
  const before = new Date(2026, 11, 16, 23, 45)
  assert.equal(remindersFor(midnight, [], before, 15).length, 1)
  assert.equal(remindersFor(midnight, [], before, 0).length, 0)
  assert.equal(remindersFor(midnight, [], new Date(2026, 11, 17), 15).length, 0)
})

test('adherence excludes future times and respects inclusive filters', () => {
  assert.deepEqual(adherence(items, taken.reports, {}, now), { taken: 1, due: 1, percent: 100 })
  assert.equal(adherence(items, skipped.reports, {}, now).percent, 0)
  const later = new Date(2026, 11, 17, 20)
  assert.equal(adherence(items, taken.reports, {}, later).percent, 50)
  assert.equal(adherence(items, [], { medicine: 'missing' }, later).percent, null)
  const end = new Date(2026, 11, 31, 23)
  assert.equal(adherence(items, taken.reports, {}, end).due, 14)
  const filters = { from: morning.date, to: morning.date }
  assert.equal(summarizeReports(taken.reports, filters).rows.length, 1)
  assert.equal(adherence(items, taken.reports, filters, end).due, 2)
})

test('export escapes user text and never creates formulas', () => {
  const xml = reportXml([{ ...skipped.reports[0], reason: '=1+1 <a>&' }], { taken: 0, due: 1, percent: 0 })
  assert.match(xml, /ss:Type="String">=1\+1 &lt;a&gt;&amp;/)
  assert.doesNotMatch(xml, /ss:Formula/)
})

test('saved reports and preferences are isolated by account', t => {
  const db = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true,
    value: { setItem: (k, v) => db.set(k, v), getItem: k => db.get(k) ?? null } })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  saveTreatments('demo', { ...skipped, reports:skipped.reports.map(row => ({...row,treatmentId:1,medicine:'A'})), lead: 0 })
  assert.equal(loadTreatments('demo').reports[0].reason, 'demo')
  assert.equal(loadTreatments('demo').lead, 0)
  assert.deepEqual(loadTreatments('other').treatments, [])
})

import { conflicts, inventoryGroups, sharedInventory, suggestions, updateStock, weekDemand } from './inventory.js'
import { authConfig } from './authConfig.js'
import { cleanSnapshot } from './treatmentStorage.js'

test('shared stock survives serialization, dose correction, and restocking without multiplying quantities', () => {
  const extra = {...exampleTreatment,id:'second',doseTimes:['09:00'],stock:{quantity:3,threshold:2,version:'second'}}
  const shared = sharedInventory([...items,extra])
  const restored = sharedInventory(JSON.parse(JSON.stringify(shared)))
  assert.deepEqual(restored.map(p=>p.stock.quantity),[3.5,3.5])
  const groups = inventoryGroups(restored,morning.date)
  assert.equal(groups.length,1)
  assert.equal(weekDemand(groups[0],[],morning.date),9)
  const result = recordDose(restored,[],morning.id,now)
  assert.deepEqual(result.treatments.map(p=>p.stock.quantity),[2.5,2.5])
  assert.equal(weekDemand(groups[0],result.reports,morning.date),8)
  const reverted = recordDose(result.treatments,result.reports,morning.id,now,'undo','',true)
  assert.deepEqual(reverted.treatments.map(p=>p.stock.quantity),[3.5,3.5])
  const stock={quantity:8,threshold:2,version:'replacement'}
  assert.ok(updateStock(restored,'second',stock).every(p=>p.stock===stock))
})

test('same medicine keeps distinct units and prevents duplicate schedules', () => {
  const extra = {...exampleTreatment,id:'second',medicineName:' '+exampleTreatment.medicineName+' '}
  assert.ok(conflicts(items,extra,morning.date))
  assert.ok(!conflicts(items,{...extra,doseTimes:['09:00']},morning.date))
  assert.ok(!conflicts(items,{...extra,weekdays:['ב׳']},morning.date))
  const different = {...extra,stockUnit:'ml'}
  assert.ok(!conflicts(items,different,morning.date))
  assert.equal(inventoryGroups([...items,different],morning.date).length,2)
  assert.deepEqual(suggestions([...items,extra],exampleTreatment.medicineName.slice(0,3)),[exampleTreatment.medicineName])
  assert.deepEqual(suggestions([], 'a'),[])
})

test('retired sample records are excluded when loading or restoring', () => {
  const state=cleanSnapshot({...taken,selectedId:exampleTreatment.id})
  assert.deepEqual(state.treatments,[])
  assert.deepEqual(state.reports,[])
  assert.equal(state.selectedId,null)
})

test('Cognito config requires matching issuer and uses the public code flow', () => {
  const env = {
    VITE_COGNITO_REGION:'us-east-1', VITE_COGNITO_USER_POOL_ID:'us-east-1_unit',
    VITE_COGNITO_ISSUER:'https://cognito-idp.us-east-1.amazonaws.com/us-east-1_unit',
    VITE_COGNITO_CLIENT_ID:'unit', VITE_COGNITO_DOMAIN:'https://auth.example.org',
    VITE_COGNITO_SCOPES:'openid email', VITE_COGNITO_CALLBACK_URL:'http://localhost:5173/',
    VITE_COGNITO_LOGOUT_URL:'http://localhost:5173/'
  }
  const {oauth} = authConfig(env).Auth.Cognito.loginWith
  assert.equal(oauth.domain,'auth.example.org')
  assert.equal(oauth.responseType,'code')
  assert.deepEqual(oauth.scopes,['openid','email'])
  assert.throws(()=>authConfig({...env,VITE_COGNITO_ISSUER:'invalid'}))
  assert.throws(()=>authConfig({...env,VITE_COGNITO_CLIENT_ID:''}))
})

import { accountEndpoint, verifyAccount } from './accountApi.js'

test('account API retains stage and passes only the signed-in ID token', async () => {
  const base = 'https://unit.execute-api.us-east-1.amazonaws.com/dev/'
  const payload = { sub:'user', iss:'issuer', aud:'client', token_use:'id', exp:Date.now()/1000+60 }
  const input = { base, idToken:{payload,toString:()=>'test-token'}, userId:'user', issuer:'issuer', clientId:'client' }
  const result = await verifyAccount(input, async (url, options) => {
    assert.equal(url,base+'me')
    assert.equal(options.method,'GET')
    assert.deepEqual(options.headers,{Authorization:'test-token'})
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    return Response.json({userId:'user'})
  })
  assert.equal(result,'verified')
  assert.equal(await verifyAccount(input,async()=>Response.json({userId:'other'})),'mismatch')
  assert.equal(await verifyAccount(input,async()=>Response.json({})),'invalid')
  assert.equal(await verifyAccount(input,async()=>new Response(null,{status:401})),'HTTP 401')
  assert.equal(await verifyAccount(input,async()=>{throw Error()}),'network')
  assert.equal(accountEndpoint('http://unit.execute-api.us-east-1.amazonaws.com/dev'),null)
  assert.equal(accountEndpoint(base+'?other=1'),null)
  let sent = false
  for (const change of [{sub:'other'},{iss:'other'},{aud:'other'},{exp:0},{token_use:'access'}]) {
    const idToken = {payload:{...payload,...change}}
    assert.equal(await verifyAccount({...input,idToken},()=>{sent=true}),'session')
  }
  assert.equal(sent,false)
})

import { stockUnitLabel } from './inventory.js'

test('numeric stock units are not displayed as a second quantity', () => {
  for (const value of ['20',' 20.5 ','٢٠','']) assert.equal(stockUnitLabel(value),'')
  for (const value of ['טבליות','mL','أقراص']) assert.equal(stockUnitLabel(value),value)
})

import { stockTotal } from './inventory.js'

test('inventory ratios use actual stock and matching historical deductions', () => {
  const stock = {quantity:18,version:'current'}
  assert.equal(stockTotal(stock),null)
  const rows = ['current','previous'].map(stockVersion=>({stockVersion,type:'done',deducted:2}))
  assert.equal(stockTotal(stock,rows),20)
  assert.equal(stockTotal({...stock,total:25},rows),25)
  assert.equal(stockTotal({...stock,total:20,quantity:0}),20)
})

test('old numeric pack count supplies the denominator once for shared inventory', () => {
  const item = {...exampleTreatment,stockUnit:'20',stock:{quantity:18,threshold:5,version:'one'}}
  const [group] = inventoryGroups([item,{...item,id:'second'}],item.startDate)
  assert.equal(group.stock.quantity,18)
  assert.equal(group.stock.total,20)
  assert.equal(stockTotal({...item.stock,total:30},[],'20'),30)
  assert.equal(stockTotal(item.stock,[],'10'),null)
  assert.equal(stockTotal(item.stock,[],'20 mg'),null)
})
