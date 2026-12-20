import { stockUnitLabel } from './inventory.js'
import { Directions } from './Directions'
import { t, locale } from './i18n'
import { useState } from 'react'

import { dailyDoses, localDate, withTimeMarker } from './dailyDoses'

function Journal({ treatments, reports, now, onReport, onDetails }) {
  const [date, setDate] = useState(localDate(now))
  const rows = date ? dailyDoses(treatments, reports, now, new Date(date + 'T12:00'))
    : [...dailyDoses(treatments, reports, now), ...reports.filter(row => row.date !== localDate(now))]
  return (
    <section className="dashboard-panel" aria-labelledby="journal-title">
      <div className="panel-header">
        <div>
          <h2 id="journal-title">{t("יומן נטילה")}</h2>
          <p>{t('בחרו תאריך להצגת המנות לפי התוכנית הנוכחית.')}</p>
        </div>
        <label className="journal-filter">{t("תאריך המנה")}
          <input type="date" value={date} onChange={event => setDate(event.target.value)} />
        </label>
        {date && <button className="text-button" onClick={() => setDate('')}>{t("כל התאריכים")}</button>}
      </div>

      <div className="dose-table-wrapper">
        <table className="dose-table">
          <thead>
            <tr>
              <th scope="col">{t("תאריך")}</th>
              <th scope="col">{t("שעה")}</th>
              <th scope="col">{t("תרופה")}</th>
              <th scope="col">{t("מצב")}</th>
              <th scope="col">{t("שעת דיווח")}</th>
              {onReport && <th scope="col">{t("פעולה")}</th>}
            </tr>
          </thead>
          <tbody>
            {!rows.length && <tr><td colSpan={onReport ? 6 : 5}>{t("אין מנות או דיווחים להצגה.")}</td></tr>}
            {withTimeMarker(rows, now, date === localDate(now)).map(dose => dose.marker ?
              <tr className="journal-now" key="now"><td colSpan={onReport ? 6 : 5}>
                <div className="now-marker"><time dir="ltr">{dose.time}</time>{t('עכשיו')}</div>
              </td></tr> : (
              <tr key={dose.id}>
                <td data-label={t("תאריך")}><time dir="ltr" dateTime={dose.date}>{dose.date.split('-').reverse().join('.')}</time></td>
                <td data-label={t("שעה")}><span dir="ltr">{dose.time}</span></td>
                <td data-label={t("תרופה")}><span>{onDetails && treatments.some(item => item.id === dose.treatmentId)
                  ? <button className="text-button" onClick={() => onDetails(dose.treatmentId)}>{dose.medicine}</button>
                  : <bdi>{dose.medicine}</bdi>} · {dose.quantity} {stockUnitLabel(dose.unit)}<Directions ids={dose.cues}/></span></td>
                <td data-label={t("מצב")}>
                  <span className={`dose-status ${dose.type}`}>
                    {t(dose.status)}{dose.reason && ' · ' + dose.reason}
                  </span>
                  {onReport && dose.note && <small className="personal-note" dir="auto">{dose.note}</small>}
                </td>
                <td data-label={t("שעת דיווח")}>{dose.reportedAt
                  ? new Date(dose.reportedAt).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
                  : '—'}</td>
                {onReport && <td data-label={t("פעולה")}>
                  {dose.type === 'upcoming' ? '—' :
                    <button className="text-button" onClick={() => onReport(dose)}>
                      {dose.reportedAt ? t("תיקון דיווח") : t("דיווח על מנה")}
                    </button>}
                </td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default Journal
