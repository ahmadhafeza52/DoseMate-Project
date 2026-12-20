import { Amplify } from 'aws-amplify'
import 'aws-amplify/auth/enable-oauth-listener'
import { authConfig } from './authConfig'

const config = authConfig(import.meta.env)
export const issuer = import.meta.env.VITE_COGNITO_ISSUER
export const clientId = config.Auth.Cognito.userPoolClientId
export const callback = config.Auth.Cognito.loginWith.oauth.redirectSignIn[0]

Amplify.configure(config)
