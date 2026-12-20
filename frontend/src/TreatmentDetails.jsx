import { stockUnitLabel } from './inventory.js'
import { Directions, Frequency } from './Directions'
import { t } from './i18n'
import { useRef, useState } from 'react'
import TreatmentStatus from './TreatmentStatus'
import Prescriptions from './Prescriptions'
import { Renewal } from './Highlights.jsx'
import CreateTreatment from './CreateTreatment'
import { copyPlan } from './activity'
import './TreatmentDetails.css'

function TreatmentDate({ value }) {
  return <time dateTime={value} dir="ltr">{value.split('-').reverse().join('.')}</time>
}

function TreatmentDetails({ treatment, treatments, onBack, onCreate, onSave, onDuplicate, storageKey, fromArchive, expired }) {
  const [editing, setEditing] = useState(false)
  const confirmation = useRef(null)

  if (editing && treatment) {
    return (
      <CreateTreatment
        treatments={treatments}
        duplicating={editing === 'copy'}
        treatment={editing === 'copy' ? copyPlan(treatment) : treatment}
        onCancel={() => setEditing(false)}
        onSave={async (updated, files) => {
          const saved = editing === 'copy' ? await onDuplicate(updated, files) : onSave(updated)
          if (saved !== false) setEditing(false)
          return saved
        }}
      />
    )
  }

  return (
    <section className="treatment-details" aria-labelledby="treatment-details-title">
        <button type="button" className="text-button" onClick={onBack}>
          <span aria-hidden="true">→ </span>
          {fromArchive ? t('חזרה לארכיון') : t("חזרה לטיפול שלי")}
        </button>

      {treatment ? (
        <>
          <div className="dashboard-panel treatment-overview">
            <header>
              <svg aria-hidden="true" viewBox="0 0 24 24" width="52" height="52">
                <g transform="rotate(45 12 12)">
                  <rect x="7" y="1" width="10" height="22" rx="5" />
                  <path d="M7 12h10" />
                </g>
              </svg>
              <div>
                <h2 id="treatment-details-title"><bdi>{treatment.medicineName}</bdi></h2>
                {expired ? <span className="treatment-status">{t('הסתיים')}</span> : <TreatmentStatus active={treatment.active} />}
              </div>
              <button type="button" className="add-treatment-button" onClick={() => setEditing(true)}>
                {t("עריכת טיפול")}
              </button>
              <button type="button" className="text-button duplicate" onClick={() => setEditing('copy')}>
                {t('שכפול טיפול')}
              </button>
            </header>
            <dl>
              <div>
                <dt>{t("כמות למנה")}</dt>
                <dd>{treatment.doseQuantity} <bdi>{stockUnitLabel(treatment.stockUnit)}</bdi></dd>
              </div>
              <div>
                <dt>{t("תקופת הטיפול")}</dt>
                <dd>
                  <TreatmentDate value={treatment.startDate} />
                  {treatment.endDate
                    ? <> {t("עד")} <TreatmentDate value={treatment.endDate} /></>
                    : t("· ללא תאריך סיום")}
                </dd>
              </div>
              <div>
                <dt>{t("ימי נטילה")}</dt>
                <dd className="dose-days">
                  <Frequency plan={treatment}/>
                </dd>
              </div>
              <div>
                <dt>{t("שעות נטילה")}</dt>
                <dd className="dose-times">
                  {treatment.doseTimes.map((time, index) => (
                    <time key={index} dateTime={time} dir="ltr">{time}</time>
                  ))}
                </dd>
              </div>
            </dl>
            <section className="treatment-instructions">
              <h3>{t("הוראות כפי שניתנו במרשם")}</h3>
              <Directions ids={treatment.cues}/>
              <p>{treatment.instructions?.trim() || t("לא הוזנו הוראות.")}</p>
            </section>
            {treatment.note && <section className="personal-note">
              <h3>{t("הערה אישית לטיפול")}</h3><p dir="auto">{treatment.note}</p>
            </section>}
            {expired ? <p>{t('תקופת הטיפול הסתיימה. אפשר לערוך את התאריכים או ליצור עותק.')}</p> :
            <button type="button" className="text-button status-action"
              onClick={() => treatment.active
                ? confirmation.current.showModal()
                : onSave({ ...treatment, active: true })}>
              {treatment.active ? t("השבתת טיפול") : t("הפעלה מחדש")}
            </button>}
            <dialog ref={confirmation} className="status-dialog" aria-labelledby="disable-title">
              <h3 id="disable-title">{t("להשבית את הטיפול ב־")}<bdi>{treatment.medicineName}</bdi>?</h3>
              <p>{t("הטיפול יופיע ברשימת הטיפולים הלא פעילים. אפשר להפעיל אותו מחדש בכל עת.")}</p>
              <form method="dialog" onSubmit={() => onSave({ ...treatment, active: false })}>
                <button type="button" className="text-button" onClick={() => confirmation.current.close()}>
                  {t("ביטול")}
                </button>
                <button className="add-treatment-button" type="submit">{t("אישור השבתה")}</button>
              </form>
            </dialog>
          </div>
          {treatment.active && !expired && <Renewal key={treatment.renewal?.expiry + ':' + treatment.renewal?.advance} treatment={treatment} save={onSave} />}
          <Prescriptions key={treatment.id} account={storageKey} treatment={treatment} save={onSave} />
        </>
      ) : (
        <div className="dashboard-panel">
          <h2 id="treatment-details-title">{t("לא נבחר טיפול.")}</h2>
          <button type="button" className="text-button" onClick={onCreate}>
            {t("הוספת טיפול")}
          </button>
        </div>
      )}
    </section>
  )
}

export default TreatmentDetails
