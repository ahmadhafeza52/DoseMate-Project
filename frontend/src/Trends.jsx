import { t, locale } from './i18n'
import { Comparison } from './Progress'
import { useState } from 'react'
import { trendPeriods } from './calendarModel'
import { adherence, summarizeReports } from './reportSummary'

export default function Trends({ treatments, reports, now, medicine }) {
  const [monthly, setMonthly] = useState(false)
  const periods = trendPeriods(now, monthly).map(period => {
    const filters = { ...period, medicine }
    const { rows } = summarizeReports(reports, filters)
    return { ...period, ...adherence(treatments, rows, filters, now) }
  })
  return (
    <section className="dashboard-panel trends">
      <div className="panel-header">
        <h2>{t("מגמת עמידה בטיפול")}</h2>
        <div className="treatment-filters">
          <button aria-pressed={!monthly} onClick={() => setMonthly(false)}>{t("שבועי")}</button>
          <button aria-pressed={monthly} onClick={() => setMonthly(true)}>{t("חודשי")}</button>
        </div>
      </div>
      <p>{t("שש התקופות האחרונות לפי התרופה שנבחרה, ללא סינון התאריכים. התקופה הנוכחית חלקית.")}</p>
      <div className="trend-bars">
        {periods.map(({ date, from, to, percent, taken, due }) => (
          <div key={from} title={from + ' – ' + to}>
            <strong dir="ltr">{percent === null ? '—' : percent + '%'}</strong>
            <div className="bar-track"><i style={{ height: (percent ?? 0) + '%' }} /></div>
            <span>{date.toLocaleDateString(locale(), monthly ? { month: 'short' } : { month: 'numeric', day: 'numeric' })}</span>
            <small dir="ltr">{taken}/{due}</small>
          </div>
        ))}
      </div>
      <p>{t("נטילות מדווחות מתוך מנות שמועדן הגיע. מקף מציין שאין מנות לחישוב.")}</p>
      <Comparison treatments={treatments} reports={reports} now={now} medicine={medicine} monthly={monthly} />
    </section>
  )
}
