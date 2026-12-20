import { useAccountCheck } from './useAccountCheck'
import AccountCheck from './AccountCheck'
import { useState } from 'react'
import { LogoutDialog } from './DashboardDialogs'
import { LanguagePicker } from './Workspace'
import { direction, t } from './i18n'
import './Admin.css'

export default function Admin({ user, onLogout, error, onLanguage }) {
  const connection = useAccountCheck(user.id)
  const [logout, show] = useState(false)
  return <main className="dm-admin" dir={direction()}>
    <header className="admin-line">
      <strong className="brand-name">DoseMate</strong>
      <LanguagePicker onLanguage={onLanguage}/>
      <button className="text-button" onClick={() => show(true)}>{t('התנתקות')}</button>
    </header>
    <h1>{t('מרכז ניהול')}</h1>
    <section className="dashboard-panel dm-box">
      <strong>{t('החשבון הנוכחי')} · <bdi>{user.email}</bdi></strong>
      <p>{t('שירות ניהול החשבונות עדיין לא מחובר.')}</p>
      <AccountCheck connection={connection}/>
      {error && <p role="alert">{error}</p>}
    </section>
    {logout && <LogoutDialog onConfirm={onLogout} onClose={() => show(false)}/>}
  </main>
}
