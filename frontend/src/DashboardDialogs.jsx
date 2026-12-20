import { stockUnitLabel } from './inventory.js'
import AccountCheck from './AccountCheck'
import { stockKey } from './inventory.js'
import { t } from './i18n'
import { useEffect, useRef, useState } from 'react'
import './DashboardDialogs.css'
import DashboardIcon from './DashboardIcon'
import { prepareAvatar } from './avatar'

export function Dialog({ title, icon, onClose, busy = false, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="account-dialog" aria-labelledby="dialog-heading"
      onCancel={event => {
        event.preventDefault()
        if (!busy) onClose()
      }}>
      <header>
        <span className="dialog-icon" aria-hidden="true">{icon}</span>
        <h2 id="dialog-heading">{title}</h2>
        <button type="button" className="dialog-close" aria-label={t("סגירה")}
          disabled={busy} onClick={onClose}>×</button>
      </header>
      {children}
    </dialog>
  )
}

export function LogoutDialog({ onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)

  async function confirmLogout() {
    if (busy) return
    setBusy(true)
    try {
      await onConfirm()
    } finally {
      onClose()
    }
  }

  return (
    <Dialog title={t("אישור התנתקות")} icon={<DashboardIcon name="logout" />} busy={busy} onClose={onClose}>
      <p>{t("האם ברצונך להתנתק מהחשבון?")}</p>
      <footer>
        <button type="button" className="text-button" disabled={busy} onClick={onClose}>{t("ביטול")}</button>
        <button type="button" className="report-button" disabled={busy} onClick={confirmLogout}>
          {busy ? t("מתנתקים…") : t("כן, להתנתק")}
        </button>
      </footer>
    </Dialog>
  )
}

export function DoseDialog({ dose, item, available, onClose, onConfirm }) {
  const editing = Boolean(dose.reportedAt)
  const [type, setType] = useState(editing ? dose.type : 'done')
  const [reason, setReason] = useState(dose.reason ?? '')
  const [note, setNote] = useState(dose.note ?? '')
  const stock = item?.stock
  const manual = editing && ((dose.type === 'done' && dose.deducted === undefined) ||
    !item || stockKey(item) !== stockKey({medicineName:dose.medicine,stockUnit:dose.unit}) ||
    dose.stockVersion !== stock?.version)
  const unchanged = editing && type === dose.type && reason.trim() === (dose.reason ?? '') && note.trim() === (dose.note ?? '')
  const clock = (
    <svg width="26" height="26" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
    </svg>
  )
  return (
    <Dialog title={editing ? t("תיקון דיווח") : t("דיווח על מנה")} icon={clock} onClose={onClose}>
      <p>{t("מועד המנה ·")} <bdi>{dose.date.split('-').reverse().join('.')}</bdi></p>
      <div className="dose-confirmation">
        <div>
          <strong><bdi>{dose.medicine}</bdi></strong>
          <div>{t("כמות למנה:")} {dose.quantity} <bdi>{stockUnitLabel(dose.unit)}</bdi></div>
        </div>
        <time dateTime={dose.time} dir="ltr">{dose.time}</time>
      </div>
      <fieldset className="outcome">
        <legend>{t("מה קרה בפועל?")}</legend>
        {Object.entries({ done: t("נלקחה"), skipped: t("דילוג"), ...(editing && { undo: t("ביטול דיווח") }) }).map(([value, label]) => (
          <label key={value}>
            <input type="radio" name="outcome" value={value} checked={type === value} onChange={() => setType(value)} />
            {label}
          </label>
        ))}
      </fieldset>
      {type === 'skipped' && <label>{t("סיבת הדילוג")}
        <input value={reason} required maxLength={200} onChange={event => setReason(event.target.value)} />
      </label>}
      {type !== 'undo' && <label>{t("הערה אישית")}
        <textarea rows={2} maxLength={500} value={note} onChange={event => setNote(event.target.value)} />
      </label>}
      {type === 'undo' && <p>{t("הדיווח יוסר מהיומן ומהדוחות.")}</p>}
      {!available ? <p role="alert">{t("המנה כבר אינה זמינה לדיווח. יש לחזור ללוח הנטילות.")}</p>
        : type === dose.type ? <p>{t("עריכת הטקסט אינה משנה את המלאי או את זמן הדיווח.")}</p>
        : manual ? <p className="stock-warning">{t("אין התאמה ודאית למלאי המקורי. יש לבדוק את הכמות ידנית לאחר התיקון.")}</p>
        : type !== 'done' ? <p>{dose.deducted ? `${t("יוחזרו למלאי")} ${dose.deducted} ${stockUnitLabel(dose.unit)}.` : t("המלאי לא ישתנה.")}</p>
        : stock && stock.quantity < dose.quantity
          ? <p className="stock-warning">{t("המלאי הרשום קטן מכמות המנה. לאחר הדיווח המלאי יעמוד על אפס.")}</p>
          : <p>{stock ? t("הדיווח יישמר ביומן וכמות המנה תופחת מהמלאי.") : t("הדיווח יישמר ביומן הנטילות.")}</p>}
      <footer>
        <button type="button" className="text-button" onClick={onClose}>{t("ביטול")}</button>
        <button type="button" className="report-button"
          disabled={!available || unchanged || (type === 'skipped' && !reason.trim())}
          onClick={() => onConfirm(type, reason, note)}>
          {type === dose.type ? t("שמירת שינויים") : type === 'undo' ? t("אישור ביטול הדיווח") : type === 'skipped' ? t("אישור דילוג") : t("אישור נטילה")}
        </button>
      </footer>
    </Dialog>
  )
}

export function ProfileDialog({ connection, user, letter, onSave, onClose, photo, onPhoto }) {
  const [name, setName] = useState(user.name || '')
  const [preview, setPreview] = useState(photo)
  const [status, setStatus] = useState('')
  const busy = status === 'saving' || status === 'loading'
  const nameChanged = name.trim() !== (user.name || '')
  const unchanged = !nameChanged && preview === photo
  const disabled = busy || unchanged || (nameChanged && !name.trim())

  async function choosePhoto(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    setStatus('loading')
    try {
      setPreview(await prepareAvatar(file))
      setStatus('')
    } catch {
      setStatus('invalidPhoto')
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (disabled) return
    setStatus('saving')
    try {
      if (nameChanged) await onSave(name.trim())
      setName(name.trim())
    } catch (error) {
      setStatus(error.name === 'NotAuthorizedException' ? 'denied' : 'error')
      return
    }
    try {
      if (preview !== photo) onPhoto(preview)
      setStatus('saved')
    } catch {
      setStatus('photoError')
    }
  }

  return (
    <Dialog title={t("עריכת פרופיל")} icon={preview ? <img src={preview} alt="" /> : letter} busy={busy} onClose={onClose}>
      <form onSubmit={submit}>
        <label>{t("שם מלא")}
          <input autoComplete="name" maxLength={2048} value={name} disabled={busy}
            onChange={event => { setName(event.target.value); setStatus('') }} />
        </label>
        {user.email && <label>{t("דוא״ל לחשבון")}
          <input dir="ltr" readOnly value={user.email} />
        </label>}
        <label>{t("תמונת פרופיל")}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} disabled={busy} />
        </label>
        <p>{t("JPG, PNG או WebP עד 5MB. התמונה נשמרת בדפדפן זה בלבד.")}</p>
        <AccountCheck connection={connection}/>
        {preview && <button className="text-button" type="button" disabled={busy}
          onClick={() => { setPreview(''); setStatus('') }}>{t("הסרת תמונה")}</button>}
        {status === 'loading' && <p role="status">{t("מכין תצוגה מקדימה…")}</p>}
        {status === 'invalidPhoto' && <p role="alert">{t("לא ניתן לפתוח את התמונה. בדקו את סוג הקובץ וגודלו.")}</p>}
        {status === 'photoError' && <p role="alert">{t("שמירת התמונה נכשלה. בדקו את האחסון המקומי.")}</p>}
        {status === 'saved' && <p role="status">{t("השינויים נשמרו.")}</p>}
        {status === 'denied' && <p role="alert">{t("אין הרשאה לעדכן את השם. יש לבדוק את ההתחברות והרשאות החשבון.")}</p>}
        {status === 'error' && <p role="alert">{t("לא ניתן לאמת את השמירה בחשבון. בדקו את החיבור ונסו שוב.")}</p>}
        <footer>
          <button type="button" className="text-button" onClick={onClose} disabled={busy}>
            {status === 'saved' ? t("סגירה") : t("ביטול")}
          </button>
          <button type="submit" className="report-button" disabled={disabled}>
            {busy ? t("שומר…") : t("שמירת שינויים")}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}
