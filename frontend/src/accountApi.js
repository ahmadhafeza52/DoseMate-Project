// The stage is part of the base URL. Never forward credentials through a redirect.
export function accountEndpoint(base) {
  if (!base) return null
  try {
    const url = new URL(base)
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash ||
        url.port || !/^[a-z0-9]+\.execute-api\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname)) return null
    return url.href.replace(/\/+$/, '') + '/me'
  } catch { return null }
}

export async function verifyAccount({base, idToken, userId, issuer, clientId, signal}, request = fetch) {
  const url = accountEndpoint(base)
  const claims = idToken?.payload
  if (!url) return 'configuration'
  if (!userId || claims?.sub !== userId || claims.iss !== issuer || claims.aud !== clientId ||
      claims.token_use !== 'id' || !(claims.exp * 1000 > Date.now())) return 'session'
  let response
  try {
    response = await request(url, {
      method:'GET', headers:{ Authorization:idToken.toString() },
      cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer', signal,
    })
  } catch { return 'network' }
  if (response.status !== 200) return 'HTTP ' + response.status
  try {
    const data = await response.json()
    if (typeof data?.userId !== 'string' || !data.userId) return 'invalid'
    return data.userId === userId ? 'verified' : 'mismatch'
  } catch { return 'invalid' }
}
