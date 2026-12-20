import { stockUnitLabel } from './inventory.js'
import { Directions } from './Directions'
import { useState } from 'react'
import { localDate, withTimeMarker } from './dailyDoses'
import { monthDates, schedule, shiftDate } from './calendarModel'
import { t, locale } from './i18n'

export function Timeline({ doses, onReport, onDetails, now, today = true }) {
  return (
    <ol className="timeline">
      {!doses.length && <li className="quiet">{t("אין מנות מתוכננות ליום זה.")}</li>}
      {withTimeMarker(doses, now, today).map(dose => dose.marker ?
        <li className="now-marker" key="now"><time dir="ltr">{dose.time}</time>{t('עכשיו')}</li> : (
        <li key={dose.id} className={dose.type}>
          <time dir="ltr">{dose.time}</time>
          <div>
            <button className="text-button" onClick={() => onDetails(dose.treatmentId)}><bdi>{dose.medicine}</bdi></button>
            <p>{dose.quantity} <bdi>{stockUnitLabel(dose.unit)}</bdi></p><Directions ids={dose.cues}/>
            {dose.note && <small className="personal-note" dir="auto">{dose.note}</small>}
          </div>
          <span className={`dose-status ${dose.type}`}>{t(dose.status)}</span>
          {today && dose.type === 'pending' && <button className="report-button" onClick={() => onReport(dose)}>{t("דיווח על מנה")}</button>}
        </li>
      ))}
    </ol>
  )
}

export default function Calendar({ now, treatments, reports, onReport, onDetails }) {
  const [selection, setSelection] = useState(null)
  const [mode, view] = useState('month')
  const selected = selection ?? now
  const dates = mode === 'month' ? monthDates(selected) : mode === 'day' ? [selected] :
    Array.from({length:7},(_,i) => shiftDate(selected,i-selected.getDay()))
  const days = schedule(treatments, reports, now, dates)
  const first = days[0].day
  const active = days.find(day => day.key === localDate(selected))
  const labels = { done: t("נלקחה"), skipped: t("דילוג"), pending: t("טרם דווח"), upcoming: t("עתידי") }
  const shift = offset => setSelection(mode === 'month' ? new Date(first.getFullYear(), first.getMonth() + offset, 1, 12) :
    shiftDate(selected,offset*(mode === 'week' ? 7 : 1)))
  return (
    <div className="calendar-layout">
      <section className="dashboard-panel calendar">
        <div className="treatment-filters calendar-tabs">
          {Object.entries({month:'חודש',week:'שבוע',day:'יום'}).map(([id,label]) =>
            <button key={id} aria-pressed={mode === id} onClick={() => view(id)}>{t(label)}</button>)}
        </div>
        <header>
          <button className="text-button" aria-label={t('הקודם')} onClick={() => shift(-1)}>‹</button>
          <h2 aria-live="polite">{mode === 'month' ? first.toLocaleDateString(locale(), { month:'long',year:'numeric' }) :
            mode === 'day' ? first.toLocaleDateString(locale(),{dateStyle:'medium'}) :
            [first,days.at(-1).day].map(day => day.toLocaleDateString(locale(),{dateStyle:'short'})).join(' – ')}</h2>
          <button className="text-button" aria-label={t('הבא')} onClick={() => shift(1)}>›</button>
          <button className="text-button" onClick={() => setSelection(null)}>{t("היום")}</button>
        </header>
        {mode === 'day' ? <label>{t('תאריך')} <input type="date" value={active.key}
          onChange={e => { if(e.target.value) setSelection(new Date(e.target.value+'T12:00')) }}/></label> :
        <div className="month-grid">
          {Array.from({ length: 7 }, (_, i) => <span key={i}>{new Date(2026, 0, 4 + i).toLocaleDateString(locale(), { weekday: 'narrow' })}</span>)}
          {days.map(({ day, key, states }, index) => (
            <button key={key} style={index ? undefined : { gridColumnStart: first.getDay() + 1 }}
              aria-label={[day.toLocaleDateString(locale(), { dateStyle: 'full' }), ...states.map(state => labels[state])].join(', ')}
              aria-pressed={active.key === key} aria-current={key === localDate(now) ? 'date' : undefined}
              onClick={() => setSelection(day)}>
              {day.getDate()}
              <span>{states.map(state => <i key={state} className={state} />)}</span>
            </button>
          ))}
        </div>}
        <div className="calendar-key">{Object.entries(labels).map(([type, label]) =>
          <span key={type}><i className={type} />{label}</span>)}</div>
        <p className="quiet">{t("הלוח משלב דיווחים קודמים עם תוכניות הטיפול הפעילות כיום.")}</p>
      </section>
      <section className="dashboard-panel">
        <h2 aria-live="polite">{active.day.toLocaleDateString(locale(), { dateStyle: 'full' })}</h2>
        <Timeline now={now} doses={active.rows} today={active.key === localDate(now)} onReport={onReport} onDetails={onDetails} />
      </section>
    </div>
  )
}
