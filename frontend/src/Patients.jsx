import { useState } from 'react'
import { Dialog } from './DashboardDialogs'
import DashboardIcon from './DashboardIcon'
import { t } from './i18n'
import './Patients.css'

export default function Patients({ companions, today }) {
  const [open, setOpen] = useState(false)
  const close = () => setOpen(false)
  const unavailable = t('שירות הליווי עדיין לא מחובר. הרשימות וההזמנות אינן זמינות כרגע.')

  return (
    <section className="dashboard-panel patients dm-box">
      <div className="panel-header">
        <div>
          <h2>{t(companions ? 'בקשות והרשאות ליווי' : 'רשימת הליווי')}</h2>
          <p>{t(companions ? 'כאן אפשר לבחור מה לשתף עם מלווה ולכמה זמן.'
            : 'כאן יופיעו הזמנות שקיבלת ואנשים שאישרו לך לצפות בטיפול שלהם.')}</p>
        </div>
        {companions && <button className="add-treatment-button" onClick={() => setOpen(true)}>
          {t('הזמנת מלווה')}
        </button>}
      </div>
      <p role="status">{unavailable}</p>
      {open && <Dialog title={t('הזמנת מלווה')} icon={<DashboardIcon name="companions" />} onClose={close}>
        <div className="dm-box">
          <label>{t('כתובת דוא״ל')}<input type="email" dir="ltr" maxLength={254} /></label>
          <label><input type="checkbox" defaultChecked />{t('צפייה')}</label>
          <label><input type="checkbox" />{t('התראות')}</label>
          <label>{t('בתוקף עד וכולל')}<input type="date" min={today} /></label>
          <small>{t('השאירו ריק לגישה ללא הגבלת זמן')}</small>
          <p>{unavailable}</p>
          <div className="dm-tools">
            <button className="add-treatment-button" disabled>{t('שליחת הזמנה')}</button>
            <button className="text-button" onClick={close}>{t('ביטול')}</button>
          </div>
        </div>
      </Dialog>}
    </section>
  )
}
