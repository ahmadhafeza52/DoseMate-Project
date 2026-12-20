import { useSyncExternalStore } from 'react'

const key = 'dosemate:demo:service-v1'
const eventName = 'dm-service-change'
const empty = { maintenance:null }
function read() {
  try { return localStorage.getItem(key) || '' } catch { return '' }
}
function subscribe(update) {
  window.addEventListener('storage',update)
  window.addEventListener(eventName,update)
  return () => {
    window.removeEventListener('storage',update)
    window.removeEventListener(eventName,update)
  }
}

export function useService() {
  const raw = useSyncExternalStore(subscribe,read,read)
  let data
  try {
    data = raw ? JSON.parse(raw) : empty
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error()
  } catch { data = empty }
  function save(update) {
    try {
      if (raw !== read()) return false
      localStorage.setItem(key,JSON.stringify({...data,...update}))
      window.dispatchEvent(new Event(eventName))
      return true
    } catch { return false }
  }
  return [data, save]
}
