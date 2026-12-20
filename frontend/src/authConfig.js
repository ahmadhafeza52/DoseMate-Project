export function authConfig(env) {
  const read = key => {
    const value = env['VITE_COGNITO_' + key]?.trim()
    if (!value) throw new Error('Missing VITE_COGNITO_' + key)
    return value
  }
  const region = read('REGION')
  const userPoolId = read('USER_POOL_ID')
  const userPoolClientId = read('CLIENT_ID')
  const issuer = read('ISSUER')
  const domain = new URL(read('DOMAIN'))
  if (!userPoolId.startsWith(region + '_') ||
      issuer !== 'https://cognito-idp.' + region + '.amazonaws.com/' + userPoolId ||
      domain.protocol !== 'https:' || domain.origin + '/' !== domain.href) {
    throw new Error('Invalid Cognito region, pool, issuer or domain')
  }
  function redirect(key) {
    const url = new URL(read(key))
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost')) ||
        url.hash || url.username || url.password || url.search) throw new Error('Invalid Cognito redirect')
    return [url.href]
  }
  const scopes = read('SCOPES').split(/[ ,]+/)
  if (!scopes.includes('openid')) throw new Error('Missing openid scope')
  const oauth = {
    domain:domain.hostname, scopes, responseType:'code',
    redirectSignIn:redirect('CALLBACK_URL'), redirectSignOut:redirect('LOGOUT_URL'),
  }
  return { Auth:{ Cognito:{ userPoolId,userPoolClientId,loginWith:{oauth} } } }
}
