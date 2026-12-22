import { downloadDocument } from './documentApi'
import { t, locale } from './i18n'
import { useEffect, useRef, useState } from 'react'
import { prescriptionFiles } from './prescriptionStore'

import { localDate } from './dailyDoses'
import PrescriptionPicker, { RenewalFields } from './PrescriptionPicker'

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


function CloudPreview({ owner, treatmentId, documentId }) {
  const [error, setError] = useState(false)

  async function openDocument() {
    setError(false)

    const tab = window.open('about:blank', '_blank')

    if (!tab) {
      setError(true)
      return
    }

    tab.opener = null

    try {
      const url = await downloadDocument(
        owner, treatmentId, documentId
      )

      tab.location.replace(url)
    } catch {
      tab.close()
      setError(true)
    }
  }

  return (
    <>
      <button
        type="button"
        className="text-button"
        onClick={openDocument}
      >
        {t("צפייה")}
      </button>
      {error && <span role="alert">
        לא ניתן לפתוח את הקובץ
      </span>}
    </>
  )
}

export default function Prescriptions({
  account, owner, treatment, save
}) {
  const { id:treatmentId, renewal } = treatment
  const [expiry, setExpiry] = useState('')
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState(null)
  const [selected, select] = useState([])
  const picker = useRef(null)
  const dialog = useRef(null)

  useEffect(() => {
    if (!account) return
    let active = true
    prescriptionFiles(account, treatmentId, {}, owner)
      .then(items => { if (active) setFiles(items) })
      .catch(() => { if (active) setError(t("לא ניתן לקרוא את המרשמים מהדפדפן. נסו לרענן את הדף.")) })
    return () => { active = false }
  }, [account, treatmentId, owner])

  function upload(event) {
    event.preventDefault()
    if (!selected.length || busy) return
    const advance = Number(new FormData(event.currentTarget).get('rxAdvance'))
    const next = expiry ? {expiry, advance} : undefined
    const changed = next?.expiry !== renewal?.expiry || next?.advance !== renewal?.advance
    changeFiles({ additions:selected }, changed ? {...treatment, renewal:next} : null)
  }

  async function changeFiles(changes, updated) {
    setBusy(true)
    setError('')
    try {
      const rows = await prescriptionFiles(account, treatmentId, changes, owner)
      if (updated && (await save(updated)) === false) {
        for (const row of rows.filter(row => !files.some(file => file.id === row.id))) {
          await prescriptionFiles(account,treatmentId,{ removeId: row.id },owner)
        }
        setError(t('השמירה נכשלה'))
        return
      }
      setFiles(rows)
      if (changes.additions) picker.current.close()
    } catch {
      setError(t("עדכון המרשמים נכשל. בדקו את הרשאות האחסון ואת המקום הפנוי בדפדפן."))
    } finally {
      setBusy(false)
    }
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
              onCancel={e => { if (busy) e.preventDefault() }} onClose={() => { setOpen(false); select([]); setError('') }}>
              {open && <form onSubmit={upload}>
                <h3>{t('העלאת מרשם')}</h3>
                <PrescriptionPicker files={selected} onChange={select} disabled={busy}/>
                <fieldset className="rx-section" disabled={busy}>
                  <legend>{t('תזכורת לחידוש מרשם')}</legend>
                  <RenewalFields expiry={expiry} setExpiry={setExpiry} advance={renewal?.advance}
                    min={expiry === renewal?.expiry ? undefined : localDate(new Date())}/>
                  {renewal && <small>{t('שינוי התאריך יעדכן את התזכורת לטיפול. ניקוי התאריך יסיר אותה.')}</small>}
                </fieldset>
                {error && <p role="alert">{error}</p>}
                <button className="add-treatment-button" disabled={!selected.length || busy}>{busy ? t('עדכון מרשמים…') : t('העלאת מרשם')}</button>
                <button className="text-button" type="button" disabled={busy} onClick={() => picker.current.close()}>{t('ביטול')}</button>
              </form>}
            </dialog>
            <button type="button" className="add-treatment-button" disabled={!files || busy}
              onClick={() => { setError(''); setExpiry(renewal?.expiry ?? ''); setOpen(true); picker.current.showModal() }}>{t("+ הוספת מרשם")}</button>
          </>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
{account && <p>{owner? 'מרשמים חדשים נשמרים בענן. קבצים ישנים עשויים להישאר במכשיר.': 'הקבצים נשמרים במכשיר זה בלבד.'}</p>}
      {account && !error && (busy || !files) && <p role="status">{t("עדכון מרשמים…")}</p>}
      {files?.length === 0 && !busy && <p>{t("אין מרשמים מצורפים לטיפול.")}</p>}
      {files?.map(item => (
        <div className="prescription-row" key={item.id}>
          <div>
            <strong><bdi>{item.file.name}</bdi></strong>
            <p>{t("הועלה ב־")}{new Date(item.uploaded).toLocaleDateString(locale())}</p>
          </div>
          {item.remote ? (<CloudPreview owner={owner}treatmentId={treatmentId}documentId={item.id}/>) : (<PreviewLink file={item.file} />)}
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
        <p>{t("העותק של")} <bdi>{pending?.file.name}</bdi> {t("יימחק מאחסון הדפדפן. הקובץ המקורי יישאר במכשיר.")} </p>
        <form method="dialog" onSubmit={() => changeFiles({ removeId: pending.id })}>
          <button type="button" className="text-button" onClick={() => dialog.current.close()}>{t("ביטול")}</button>
          <button type="submit" className="add-treatment-button">{t("אישור מחיקה")}</button>
        </form>
      </dialog>
    </section>
  )
}
