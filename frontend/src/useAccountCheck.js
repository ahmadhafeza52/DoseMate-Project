import { useEffect, useState } from 'react'
import { fetchAuthSession } from 'aws-amplify/auth'
import { clientId, issuer } from './amplifyConfig'
import { ensureAccountProfile } from './accountApi'

const base = import.meta.env.VITE_API_BASE_URL

export function useAccountCheck(userId) {
  const [status, setStatus] = useState('busy')
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!base || !userId) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      controller.abort()
      setStatus('network')
    }, 12000)
    async function check() {
      try {
        const {tokens} = await fetchAuthSession()
        if (controller.signal.aborted) return
        const result = await ensureAccountProfile({
          base, userId, issuer, clientId, idToken:tokens?.idToken, signal:controller.signal,
        })
        if (!controller.signal.aborted) setStatus(result)
      } catch {
        if (!controller.signal.aborted) setStatus('session')
      } finally { clearTimeout(timer) }
    }
    check()
    return () => { clearTimeout(timer); controller.abort() }
  }, [userId, attempt])

  return {status,retry:() => {setStatus('busy');retry(n => n+1)}}
}
