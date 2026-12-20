import { t, locale } from './i18n'
import { useState } from 'react'
import { summarizeReports, adherence } from './reportSummary'
import { downloadReport } from './reportExport'
import Trends from './Trends'
import { Heatmap } from './Progress'
import './History.css'
import ReportPdf from './ReportPdf'
import { historyRows } from './reportSummary'

const initialFilters = { from: '', to: '', medicine: '' }

export default function History({ reports, treatments, now, readOnly }) {
  const clock = new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' })
  const [exportError, setExportError] = useState(false)
  const [filters, setFilters] = useState(initialFilters)
  const { from, to, medicine } = filters
  const invalid = from && to && from > to
  const medicines = [...new Set([...reports.map(row => row.medicine), ...treatments.map(item => item.medicineName)])].sort((a, b) => a.localeCompare(b, locale()))
  const { rows, days, breakdown } = summarizeReports(reports, filters)
  const stats = adherence(treatments, rows, filters, now)
  const detail = historyRows(treatments, rows, filters, now)

  function changeFilter(event) {
    setFilters({ ...filters, [event.target.name]: event.target.value })
  }

  return (
    <section className="history" aria-label={t("דוח נטילות")}>
      <div className="dashboard-panel">
        <h2>{t("דוח נטילות")}</h2>
        <p>{t("נטילות ודילוגים לפי תאריך המנה המתוכנן, כולל שני קצוות הטווח.")}</p>
        <p className="print-only">{from || t("מתחילת התוכנית")} {t("עד")} {to || t("היום")} · {medicine || t("כל התרופות")}</p>
        <div className="history-filters">
          <label>{t("מתאריך")}
            <input type="date" name="from" value={from} max={to || undefined} onChange={changeFilter} />
          </label>
          <label>{t("עד תאריך")}
            <input type="date" name="to" value={to} min={from || undefined} onChange={changeFilter} />
          </label>
          <label>{t("תרופה")}
            <select name="medicine" value={medicine} onChange={changeFilter}>
              <option value="">{t("כל התרופות")}</option>
              {medicines.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <button type="button" className="text-button" onClick={() => setFilters(initialFilters)}>
            {t("איפוס סינון")}
          </button>
        </div>
        {invalid && <p role="alert">{t("תאריך ההתחלה חייב להיות לפני תאריך הסיום או זהה לו.")}</p>}
      </div>
      {!invalid && <Trends treatments={treatments} reports={reports} now={now} medicine={medicine} />}
      {!invalid && <Heatmap treatments={treatments} reports={reports} now={now} medicine={medicine} />}
      {!invalid && stats.due > 0 && <section className="dashboard-panel adherence">
        <h2>{t("עמידה בטיפול · אומדן")} {stats.percent}%</h2>
        <progress value={stats.taken} max={stats.due} aria-label={t("מנות שדווחו כנלקחות")} />
        <p>{stats.taken} {t("מתוך")} {stats.due} {t("מנות שמועדן הגיע דווחו כנלקחות. דילוג או היעדר דיווח אינם נספרים כנטילה.")}</p>
        <p>{t("האומדן משלב את התוכניות הפעילות כיום עם דיווחי העבר. שינוי או השבתת טיפול עשויים לשנות את האומדן לתאריכים קודמים.")}</p>
      </section>}
      {detail.limited && <p role="status">{t('מנות ללא דיווח מוצגות עד שנה אחורה מסוף הטווח. לכל הדיווחים נשמר הטווח שנבחר.')}</p>}
      {!invalid && (detail.rows.length === 0 ? (
        <p className="dashboard-panel" role="status">
          {reports.length ? t("לא נמצאו דיווחים בסינון שנבחר.") : t("לאחר דיווח על נטילה במסך ״הטיפול שלי״, הדיווח יופיע כאן.")}
        </p>
      ) : (
        <>
          <div className="export-actions">
            <ReportPdf key={JSON.stringify([filters, detail.rows.length, rows.length])} rows={detail.rows}
              range={[from || t('מתחילת התוכנית'), to || t('היום'), medicine].join('  ·  ')} />
            {!readOnly && <>
            <button className="add-treatment-button" onClick={() => window.print()}>{t("הדפסה או שמירה כ־PDF")}</button>
            <button className="text-button" onClick={() => {
              try {
                downloadReport(rows, stats)
                setExportError(false)
              } catch {
                setExportError(true)
              }
            }}>{t("ייצוא ל־Excel")}</button>
            {exportError && <p role="alert">{t("יצירת הקובץ נכשלה. נסו שוב.")}</p>}
            </>}
          </div>
          <div className="summary-cards" aria-live="polite">
            <div className="summary-card">{t("מנות שדווחו")}<strong>{rows.length}</strong></div>
            <div className="summary-card">{t("ימים עם דיווחים")}<strong>{days}</strong></div>
            <div className="summary-card">{t("תרופות שונות")}<strong>{breakdown.length}</strong></div>
          </div>
          <section className="dashboard-panel">
            <h2>{t("מספר דיווחים לפי תרופה")}</h2>
            {breakdown.map(([name, count]) => (
              <div key={name} className="history-bar">
                <bdi>{name}</bdi>
                <span aria-hidden="true"><i style={{ width: `${100 * count / rows.length}%` }} /></span>
                <strong>{count}</strong>
              </div>
            ))}
          </section>
          <section className="dashboard-panel">
            <h2>{t("פירוט הדיווחים")}</h2>
            <div className="dose-table-wrapper" role="region" tabIndex={0} aria-label={t('פירוט דיווחי נטילה')}>
              <table className="dose-table" aria-label={t("פירוט דיווחי נטילה")}>
                <thead><tr>
                  <th>{t("תאריך המנה")}</th><th>{t("תרופה")}</th><th>{t("כמות")}</th><th>{t("שעה מתוכננת")}</th><th>{t("דיווח")}</th><th>{t("מצב וסיבה")}</th>
                </tr></thead>
                <tbody>
                  {detail.rows.map(row => (
                    <tr key={row.id}>
                      <td data-label={t("תאריך המנה")}><time dateTime={row.date} dir="ltr">{row.date.split('-').reverse().join('.')}</time></td>
                      <td data-label={t("תרופה")}><bdi>{row.medicine}</bdi></td>
                      <td data-label={t("כמות")}><span>{row.quantity} <bdi>{row.unit}</bdi></span></td>
                      <td data-label={t("שעה מתוכננת")}>{row.time}</td>
                      <td data-label={t("דיווח")}>{row.reportedAt ? <time dateTime={row.reportedAt} dir="ltr">{new Date(row.reportedAt).toLocaleDateString(locale())} {clock.format(new Date(row.reportedAt))}</time> : '—'}</td>
                      <td data-label={t("מצב וסיבה")}>{t(row.status)}{row.reason && ' · ' + row.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ))}
    </section>
  )
}
