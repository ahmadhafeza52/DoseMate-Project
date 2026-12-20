import { useState } from 'react'
import { t } from './i18n'
import './Dashboard.css'

const demo = 'הדמיה מקומית בלבד. לא יישלח דוא״ל ולא ישתנו חשבונות אמיתיים.'

export function Mail({ email, storageKey }) {
  const key = storageKey + ':mail'
  const read = () => storageKey && localStorage.getItem(key) || 'off'
  const [state, set] = useState(() => {
    try { return read() } catch { return 'error' }
  })
  const [enabled, toggle] = useState(['pending','active'].includes(state))
  const [message, show] = useState('')
  function save(value, message) {
    try {
      if (storageKey) localStorage.setItem(key, value)
      set(value)
      toggle(value !== 'off')
      show(message)
    } catch { show('השמירה נכשלה') }
  }
  function refresh() {
    try { save(storageKey ? read() : state, 'המצב עודכן') } catch { show('השמירה נכשלה') }
  }
  const labels = { off:'כבוי', pending:'ממתין לאישור', active:'פעיל', error:'השמירה נכשלה' }
  return <section className="dashboard-panel dm-box">
    <div className="dm-row"><h2>{t('התראות בדוא״ל')}</h2><span className="dm-tag">{t(labels[state])}</span></div>
    <bdi>{email}</bdi><p>{t(demo)}</p>
    <label><input type="checkbox" checked={enabled} onChange={e => toggle(e.target.checked)} />{t('קבלת התראות בדוא״ל')}</label>
    {state === 'pending' && <p>{t('יש לאשר את המינוי בקישור בדוא״ל. אימות החשבון נפרד מאישור המינוי.')}</p>}
    <div className="dm-tools">
      <button className="add-treatment-button" onClick={() => save(!enabled ? 'off' : state === 'active' ? state : 'pending','המצב עודכן')}>{t('שמירת העדפה')}</button>
      {state === 'pending' && <>
        <button className="text-button" onClick={() => show('שליחה חוזרת הודגמה בלבד')}>{t('שליחת אישור מחדש')}</button>
        <button className="text-button" onClick={() => save('active','המצב עודכן')}>{t('הדמיית אישור')}</button></>}
      <button className="text-button" onClick={refresh}>{t('רענון מצב')}</button>
    </div>
    <div role="status">{t(message)}</div>
  </section>
}
