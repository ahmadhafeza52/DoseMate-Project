import test from 'node:test'
import assert from 'node:assert/strict'
import { mergePlans, treatmentApi } from '../src/treatmentApi.js'

const base = 'https://example.execute-api.us-east-1.amazonaws.com/dev'
const plan = { id:'abc', medicineName:'Sample', stockUnit:'tablet', doseQuantity:1,
  startDate:'2026-12-21', endDate:'', instructions:'', active:true, weekdays:['א׳'], doseTimes:['08:00'] }
const session = async () => ({tokens:{idToken:{toString:()=> 'mock',
  payload:{sub:'owner',token_use:'id',iss:'issuer',aud:'client',exp:Date.now()/1000+60}}}})
const api = request => treatmentApi({base,session,issuer:'issuer',clientId:'client',request})
const ok = (data,status=200) => ({status, json:async()=>data})

test('GET requests only the authenticated account',async()=>{
  const client=api((url,opts)=>{
    assert.equal(url,base+'/treatments')
    assert.equal(opts.headers.Authorization,'mock')
    assert.equal(opts.redirect,'error')
    assert.equal(opts.method,'GET')
    return ok({treatments:[plan]})
  })
  assert.deepEqual(await client.list('owner'),[plan])
})
test('POST strips local and identity fields and uses the server id',async()=>{
  const client=api((url,opts)=>{
    const body=JSON.parse(opts.body)
    for(const key of ['userId','id','stock','files','active','cloud']) assert.ok(!(key in body))
    assert.equal(opts.method,'POST')
    return ok({...plan,id:'server'},201)
  })
  const added=await client.create('owner',{...plan,stock:{quantity:2},files:[],userId:'x',cloud:true})
  assert.equal(added.id,'server')
})
test('PUT sends an explicit renewal removal',async()=>{
  await api((url,opts)=>{
    assert.equal(opts.method,'PUT')
    assert.equal(url,base+'/treatments/abc')
    assert.equal(JSON.parse(opts.body).renewal,null)
    return ok(plan)
  }).update('owner',plan)
})
test('prevent sending credentials for other users',async()=>{
  let calls=0
  await assert.rejects(api(()=>calls++).list('other'),/Session/)
  assert.equal(calls,0)
})
test('surface schedule conflict',async()=>{
  await assert.rejects(api(()=>ok({},409)).create('owner',plan),{status:409})
})
test('keep older records and device inventory without duplicating cloud items',()=>{
  const local={...plan,id:'old',medicineName:'Other'}
  const cloud={...plan,stock:{quantity:4,threshold:1},cloud:true}
  const rows=mergePlans([local,cloud],[plan])
  assert.equal(rows.length,2)
  assert.equal(rows[1].stock.quantity,4)
  assert.deepEqual(mergePlans(rows,[plan]),rows)
  assert.deepEqual(mergePlans(rows,[]),[local])
})
test('device pause survives reload',()=>{
  assert.equal(mergePlans([{...plan,cloud:true,devicePaused:true}],[plan])[0].active,false)
})
