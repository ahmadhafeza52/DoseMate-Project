import { useState } from 'react'
import { t } from './i18n'
import { localDate } from './dailyDoses'
import { decryptBackup, encryptBackup } from './personalData'
import { Dialog } from './DashboardDialogs'

export function Backup({ snapshot, restore }) {
  const [importing, mode] = useState(false)
  const [busy, wait] = useState(false)
  const [pending, preview] = useState(null)
  const [error, warn] = useState('')
  async function run(e) {
    e.preventDefault()
    if (busy) return
    const form = e.currentTarget
    const data = new FormData(form)
    const password = data.get('password')
    warn('')
    if (!importing && password !== data.get('repeat')) return warn('הסיסמאות אינן זהות')
    wait(true)
    try {
      if (importing) preview(await decryptBackup(data.get('file'),password))
      else {
        const blob = await encryptBackup(snapshot,password)
        const link = document.createElement('a')
        link.download = 'DoseMate-'+localDate(new Date())+'.dmbackup'
        link.href = URL.createObjectURL(blob)
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href),30000)
      }
      form.reset()
    } catch { warn(importing ? 'הקובץ לא תקין או שהסיסמה שגויה.' : 'יצירת הקובץ נכשלה. נסו שוב.') }
    finally { wait(false) }
  }
  return <section className="dashboard-panel dm-box backup">
    {!import.meta.env.DEV && <p>{t("השמירה זמנית. רענון הדף או יציאה מהחשבון ימחקו את השינויים.")}</p>}
    <p>{t('כולל טיפולים, מלאי, דיווחים ותזכורות. קבצים, טיוטות ופרטי חשבון אינם כלולים.')}</p>
    <div className="dm-tools">{[false,true].map(value => <button key={String(value)} disabled={busy} className="text-button"
      aria-pressed={importing === value} onClick={() => {mode(value);warn('')}}>{t(value ? 'שחזור מקובץ' : 'יצירת גיבוי')}</button>)}</div>
    <p>{t('השתמשו בסיסמה נפרדת של 12 תווים לפחות. ללא הסיסמה אין דרך לשחזר את הקובץ.')}</p>
    <form key={String(importing)} onSubmit={run} className="dm-tools">
      {importing && <label>{t('בחירת קובץ')}<input name="file" type="file" accept=".dmbackup" required/></label>}
      <label>{t('סיסמת גיבוי')}<input type="password" autoComplete="new-password" name="password" minLength={12} required/></label>
      {!importing && <label>{t('אימות סיסמה')}<input type="password" autoComplete="new-password" name="repeat" minLength={12} required/></label>}
      <button className="add-treatment-button" disabled={busy}>{busy ? '…' : t(importing ? 'תצוגה מקדימה' : 'הורדת גיבוי')}</button>
    </form>
    {error && <p role="alert">{t(error)}</p>}
    {pending && <Dialog title={t('שחזור מקובץ')} onClose={() => preview(null)}>
      <p>{pending.treatments.length} {t('טיפולים')} · {pending.reports.length} {t('דיווחים')}</p>
      <p>{t('השחזור יחליף את הנתונים הנוכחיים בחשבון זה. מומלץ לשמור גיבוי קודם.')}</p>
      <footer>
        <button className="text-button" onClick={() => preview(null)}>{t('ביטול')}</button>
        <button className="add-treatment-button" onClick={() => {
          if (!restore(pending)) warn('השמירה נכשלה')
          preview(null)
        }}>{t('החלפה ושחזור')}</button>
      </footer>
    </Dialog>}
  </section>
}
