import { useState } from 'react'
import { useService } from './serviceStore'
import { t,locale } from './i18n'
import { LogoutDialog } from './DashboardDialogs'
import './ServiceDesk.css'

const stamp = at => new Date(at).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'})

export function MaintenanceControl() {
  const [{maintenance},save] = useService()
  const [message, notify] = useState('')
  function change(value) {
    notify(save({maintenance:value}) ? 'המצב עודכן' : 'השמירה נכשלה')
  }
  function submit(e) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const time = new Date(form.get('until')).getTime()
    if (!(time>Date.now())) return notify('בחרו מועד עתידי')
    change({time,text:form.get('text').trim()})
  }
  return <section className="dashboard-panel dm-box desk">
    <h2>{t('מצב תחזוקה')} · {t(maintenance ? 'פעיל' : 'כבוי')}</h2>
    <p>{t('ההדמיה חלה על משתמשים בדפדפן זה עד לכיבוי ידני. זמן החזרה הוא הערכה.')}</p>
    {maintenance ? <><p>{maintenance.text} · {stamp(maintenance.time)}</p>
      <button className="add-treatment-button" onClick={() => change(null)}>{t('כיבוי תחזוקה')}</button></> :
      <form className="dm-box" onSubmit={submit}>
        <label>{t('הודעה למשתמשים')}<textarea name="text" maxLength={400}/></label>
        <label>{t('חזרה משוערת')}<input type="datetime-local" required name="until"/></label>
        <button className="add-treatment-button">{t('הפעלת תחזוקה')}</button>
      </form>}
    <p role="status">{t(message)}</p>
  </section>
}

export function Maintenance({ info, logout }) {
  const [ask,show] = useState(false)
  return <main className="service-pause">
    <section className="dashboard-panel dm-box">
      <img width="66" src="/dose.svg" alt="DoseMate"/>
      <h1>{t('מצב תחזוקה')}</h1><p dir="auto">{info.text}</p>
      <strong>{t('חזרה משוערת')} · {stamp(info.time)}</strong>
      <p>{t('הדמיה מקומית בלבד. לא יישלח דוא״ל ולא ישתנו חשבונות אמיתיים.')}</p>
      {import.meta.env.DEV && <a href="#admin-preview">{t('הדמיית מנהל')}</a>}
      <button className="text-button" onClick={() => show(true)}>{t('התנתקות')}</button>
    </section>
    {ask && <LogoutDialog onClose={() => show(false)} onConfirm={logout}/>}
  </main>
}
