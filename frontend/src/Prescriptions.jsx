import { t, locale } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { prescriptionFiles } from './prescriptionStore'

const formats = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

function PreviewLink({ file }) {
  const link = useRef(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    link.current.href = url
    return () => URL.revokeObjectURL(url)
  }, [file])
  return (
    <a ref={link} target="_blank" rel="noopener noreferrer" aria-label={`${t("צפייה בקובץ")} ${file.name} ${t("בחלון חדש")}`}>
      {t("צפייה")}
    </a>
  )
}

export default function Prescriptions({ account, treatmentId }) {
  const [files, setFiles] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(null)
  const input = useRef(null)
  const [selected, select] = useState([])
  const picker = useRef(null)
  const dialog = useRef(null)

  useEffect(() => {
    if (!account) return
    let active = true
    prescriptionFiles(account, treatmentId)
      .then(items => { if (active) setFiles(items) })
      .catch(() => { if (active) setError(t("לא ניתן לקרוא את המרשמים מהדפדפן. נסו לרענן את הדף.")) })
    return () => { active = false }
  }, [account, treatmentId])

  async function changeFiles(changes) {
    setBusy(true)
    setError('')
    try {
      setFiles(await prescriptionFiles(account, treatmentId, changes))
      if (changes.additions) picker.current.close()
    } catch {
      setError(t("עדכון המרשמים נכשל. בדקו את הרשאות האחסון ואת המקום הפנוי בדפדפן."))
    } finally {
      setBusy(false)
    }
  }

  function upload(event) {
    const additions = Array.from(event.target.files)
    event.target.value = ''
    if (!additions.length) return
    if (additions.some(file => !file.size || !formats.includes(file.type))) {
      setError(t("לא נוספו קבצים. יש לבחור קובצי PDF, JPG, PNG או WebP שאינם ריקים."))
      return
    }
    setError('')
    select(additions)
  }

  return (
    <section className="dashboard-panel prescription-panel" aria-labelledby="prescriptions-title">
      <header className="treatment-prescriptions">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="44" height="44">
          <path d="M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h4" />
        </svg>
        <h3 id="prescriptions-title">{t("מרשמים פרטיים")}</h3>
        {account && (
          <>
            <dialog className="dm-dialog" ref={picker} aria-label={t('העלאת מרשם')}
              onCancel={e => { if (busy) e.preventDefault() }} onClose={() => { select([]); setError('') }}>
              <form onSubmit={e => { e.preventDefault(); if (selected.length && !busy) changeFiles({ additions: selected }) }}>
                <h3>{t('העלאת מרשם')}</h3>
                <input hidden multiple type="file" ref={input} accept={formats.join(',')} onChange={e => { select([]); upload(e) }} />
                <button type="button" disabled={busy} className="text-button" onClick={() => input.current.click()}>{t('בחירת קובץ')} · PDF / JPG / PNG / WebP</button>
                <bdi>{selected.map(file => file.name).join(', ')}</bdi>
                {error && <p role="alert">{error}</p>}
                <button className="add-treatment-button" disabled={!selected.length || busy}>{busy ? t('עדכון מרשמים…') : t('העלאת מרשם')}</button>
                <button className="text-button" type="button" disabled={busy} onClick={() => picker.current.close()}>{t('ביטול')}</button>
              </form>
            </dialog>
            <button type="button" className="add-treatment-button" disabled={!files || busy}
              onClick={() => { setError(''); picker.current.showModal() }}>{t("+ הוספת מרשם")}</button>
          </>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {account && <p>{t("הקבצים נשמרים בדפדפן זה בלבד, גם לאחר התנתקות.")}</p>}
      {account && !error && (busy || !files) && <p role="status">{t("עדכון מרשמים…")}</p>}
      {files?.length === 0 && !busy && <p>{t("אין מרשמים מצורפים לטיפול.")}</p>}
      {files?.map(item => (
        <div className="prescription-row" key={item.id}>
          <div>
            <strong><bdi>{item.file.name}</bdi></strong>
            <p>{t("הועלה ב־")}{new Date(item.uploaded).toLocaleDateString(locale())}</p>
          </div>
          <PreviewLink file={item.file} />
          <button type="button" className="text-button" disabled={busy}
            aria-label={`${t("מחיקת")} ${item.file.name}`}
            onClick={() => {
              setPending(item)
              dialog.current.showModal()
            }}>{t("מחיקה")}</button>
        </div>
      ))}
      <dialog ref={dialog} className="status-dialog" aria-labelledby="delete-file-title"
        onClose={() => setPending(null)}>
        <h3 id="delete-file-title">{t("למחוק את המרשם?")}</h3>
        <p>{t("העותק של")} <bdi>{pending?.file.name}</bdi> {t("יימחק מאחסון הדפדפן. הקובץ המקורי יישאר במכשיר.")}</p>
        <form method="dialog" onSubmit={() => changeFiles({ removeId: pending.id })}>
          <button type="button" className="text-button" onClick={() => dialog.current.close()}>{t("ביטול")}</button>
          <button type="submit" className="add-treatment-button">{t("אישור מחיקה")}</button>
        </form>
      </dialog>
    </section>
  )
}
