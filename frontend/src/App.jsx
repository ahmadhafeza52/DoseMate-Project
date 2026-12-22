import { callback, issuer, clientId } from './amplifyConfig'
import { rolesFor } from './adminModel'
import { lazy, Suspense, useEffect, useState } from 'react'
import './App.css'
import Registration from './Registration'
import Verification from './Verification'
import { LanguagePicker } from './Workspace'
import { direction, locale, setLocale, t } from './i18n'

import {
  signInWithRedirect,
  signOut,
  fetchAuthSession,
  fetchUserAttributes,
  updateUserAttribute,
} from 'aws-amplify/auth'
import { Hub } from 'aws-amplify/utils'

const Dashboard = lazy(() => import('./Dashboard'))
const Admin = lazy(() => import('./Admin'))

function Loading() {
  return <span className="load-status" role="status">{t("טוען את DoseMate…")}</span>
}

const supportedScreens = [
  'dashboard', 'journal', 'create-treatment', 'treatment', 'inventory', 'history', 'notifications',
  'calendar', 'archive', 'patients', 'companions',
]

function getScreenFromHash() {
  const screen = window.location.hash.slice(1)
  return supportedScreens.includes(screen) ? screen : 'dashboard'
}

function App() {
  const [language, setLanguage] = useState(locale)
  function changeLanguage(value) {
    setLocale(value)
    setLanguage(value)
  }
  const [user, setUser] = useState(null)
  const [registration, register] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [screen, setScreen] = useState(getScreenFromHash)

  useEffect(() => {
    const syncScreen = () => setScreen(getScreenFromHash())

    window.addEventListener('hashchange', syncScreen)
    return () => window.removeEventListener('hashchange', syncScreen)
  }, [])

  useEffect(() => {
    let active = true
    let revision = 0
    let refreshTimer
    function clearUser() {
      revision++
      clearTimeout(refreshTimer)
      setUser(null)
      setLoading(false)
    }

    const checkUser = async () => {
      const current = ++revision
      clearTimeout(refreshTimer)
      try {
        const session = await fetchAuthSession()
        const payload = session.tokens?.idToken?.payload

        if (!active || current !== revision) return

        if (payload) {
          const expiry = Math.min(payload.exp,session.tokens.accessToken.payload.exp)*1000
          if (!payload.sub || payload.iss !== issuer || payload.aud !== clientId ||
              !Number.isFinite(expiry) || expiry <= Date.now()) {
            clearUser()
            setError(t('החיבור פג. יש להתחבר מחדש.'))
            return
          }
          refreshTimer = setTimeout(checkUser,expiry-Date.now()+500)
          const groups = payload['cognito:groups']
          if (payload['custom:blocked'] === 'true') {
            setUser(null)
            setError(t('החשבון חסום'))
            return
          }
          const attributes = await fetchUserAttributes().catch(() => ({}))
          if (!active || current !== revision) return
          if (attributes.sub && attributes.sub !== payload.sub) return clearUser()
          const fullName = [attributes.given_name || payload.given_name, attributes.family_name || payload.family_name]
            .filter(Boolean)
            .join(' ')

          register(null)
          setUser({
            id: payload.sub,
            ...rolesFor(groups),
            email: attributes.email || payload.email || '',
            name: attributes.name || payload.name || fullName,
            given_name: payload.given_name || '',
            family_name: payload.family_name || '',
            email_verified: payload.email_verified,
          })
          setError('')
        } else {
          setUser(null)
        }
      } catch {
        if (!active || current !== revision) return

        setUser(null)
        setError(t("אירעה שגיאה בטעינת המשתמש."))
      } finally {
        if (active && current === revision) {
          setLoading(false)
        }
      }
    }

    const unsubscribe = Hub.listen('auth', ({ payload }) => {
      switch (payload.event) {
        case 'tokenRefresh_failure':
          clearUser()
          setError(t('החיבור פג. יש להתחבר מחדש.'))
          break
        case 'signedIn':
        case 'signInWithRedirect':
          checkUser()
          break

        case 'signedOut':
          clearUser()
          break

        case 'signInWithRedirect_failure':
          clearUser()
          setError(t("ההתחברות נכשלה. נסה שוב."))
          setLoading(false)
          break
      }
    })

    checkUser()
    const refresh = () => { if (!document.hidden) checkUser() }
    document.addEventListener('visibilitychange', refresh)

    return () => {
      active = false
      clearTimeout(refreshTimer)
      unsubscribe()
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const handleNavigate = nextScreen => {
    if (!supportedScreens.includes(nextScreen)) return
    setScreen(nextScreen)
    const nextHash = '#' + nextScreen
    if (window.location.hash !== nextHash) window.location.hash = nextHash
  }

  const handleLogin = async () => {
    try {
      setError('')
      if (location.origin !== new URL(callback).origin) {
        setError(t('יש לפתוח את האתר בכתובת') + ' ' + callback)
        return
      }
      await signInWithRedirect()
    } catch {
      setError(t("אירעה שגיאה בהתחברות. נסה שוב."))
    }
  }

  function back() {
    register(null)
    setError('')
  }

  const saveProfile = async (name) => {
    await updateUserAttribute({ userAttribute: { attributeKey: 'name', value: name } })
    const attributes = await fetchUserAttributes()
    if (attributes.name !== name) throw new Error('Profile update not verified')
    setUser(current => current?.id === user.id ? { ...current, name: attributes.name } : current)
  }

  const handleLogout = async () => {
    try {
      setError('')
      await signOut()
      setUser(null)
    } catch {
      setError(t("אירעה שגיאה בהתנתקות."))
    }
  }

  if (loading) return <Loading />

  if (user) {
    if (user.admin) {
      return <Suspense fallback={<Loading />}><Admin key={user.id} user={user} onLanguage={changeLanguage} onLogout={handleLogout} error={error} /></Suspense>
    }
    return (
      <>
        {error && (
          <div className="auth-message" role="alert" dir={direction()}>
            {error}
          </div>
        )}

        <Suspense fallback={<Loading />}>
        <Dashboard
          key={user.id}
          user={user}
          language={language}
          onLanguage={changeLanguage}
          screen={screen}
          onLogout={handleLogout}
          onSaveProfile={saveProfile}
          onNavigate={handleNavigate}
        />
        </Suspense>
      </>
    )
  }

  return (
    <main className="app-container" dir={direction()}>
      <header className="brand-header">
        <LanguagePicker onLanguage={changeLanguage} />
        <a className="brand-name" href="#dashboard" aria-label={t("DoseMate – דף הבית")}>DoseMate</a>
        <div className="brand-divider"></div>
        <div className="brand-description">{t("ניהול טיפול תרופתי")}</div>
      </header>

      <section className="auth-section">
        <div className="auth-card">
          {registration === true ? <Registration back={back} verify={register} /> :
            registration !== null ? <Verification back={back} email={registration} /> : <>

          <div className="auth-title">
            <h1>{t("ברוכים הבאים ל־DoseMate")}</h1>
            <p>{t("ניהול הטיפול התרופתי שלך במקום אחד")}</p>
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={handleLogin}
          >
            {t("התחברות")}
          </button>

          <button
            type="button"
            className="secondary-button"
            onClick={() => register(true)}
          >
            {t("יצירת חשבון חדש")}
          </button>
          <button className="text-button" onClick={() => register('')}>{t('אימות חשבון')}</button>

          {error && (
            <div className="auth-message" role="alert">
              {error}
              <button type="button" className="text-button" onClick={() => window.location.reload()}>{t("ניסיון חוזר")}</button>
            </div>
          )}
          </>}
        </div>
      </section>

      <footer className="app-footer">
        <span>DoseMate</span>
        <span>Medication Management System</span>
      </footer>
    </main>
  )
}

export default App
