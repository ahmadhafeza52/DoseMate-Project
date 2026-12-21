import { fetchAuthSession } from 'aws-amplify/auth'
import { issuer, clientId } from './amplifyConfig'
import { accountEndpoint } from './accountApi'
import { stockKey } from './inventory'

const endpoint = accountEndpoint(import.meta.env.VITE_API_BASE_URL)
export async function care(owner, path, method='GET', data, signal) {
  const token = (await fetchAuthSession()).tokens?.idToken
  const claims = token?.payload
  if (!endpoint || !owner || claims?.sub !== owner || claims.iss !== issuer ||
      claims.aud !== clientId || claims.token_use !== 'id' || !(claims.exp*1000 > Date.now())) throw Error('Session')
  const headers = {Authorization:token.toString()}
  if (data) headers['Content-Type']='application/json'
  const res = await fetch(endpoint.slice(0,-3)+path,{
    method, headers, body:data ? JSON.stringify(data) : undefined, signal:signal || AbortSignal.timeout(20000),
    redirect:'error', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
  })
  if (!res.ok) throw Object.assign(Error('Cloud request failed'),{status:res.status})
  return res.json()
}

export function attachStock(plans, inventory) {
  const balances = new Map(inventory.map(row => [stockKey(row),row]))
  return plans.map(plan => {
    const row = balances.get(stockKey(plan))
    if (!row) return plan.stock?.inventoryId ? {...plan,stock:undefined} : plan
    return {...plan,stock:{quantity:row.quantity,threshold:row.threshold,
      inventoryId:row.inventoryId,serverVersion:row.version,version:row.inventoryId}}
  })
}

export async function storeStock(owner, plan, input) {
  const {medicineName,stockUnit,stock} = plan
  const {quantity,threshold,addition} = input
  if (!stock?.inventoryId) return care(owner,'/inventory','POST',{medicineName,stockUnit,quantity,threshold})
  const path='/inventory/'+encodeURIComponent(stock.inventoryId)
  const version=stock.serverVersion
  return addition !== undefined
    ? care(owner,path+'/restock','POST',{amount:addition,threshold,version})
    : care(owner,path,'PUT',{quantity,threshold,version})
}
