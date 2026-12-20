import { useEffect, useMemo, useRef, useState } from 'react'
import { comparePeriods, progress, streak, yearActivity } from './activity'
import { locale, t } from './i18n'
import { Count } from './QuickActions'
import { localDate } from './dailyDoses'

export function Welcome({ user, now, treatments, reports, doses, children }) {
  const hour = now.getHours()
  const greeting = hour < 5 || hour >= 22 ? 'לילה טוב' : hour < 12 ? 'בוקר טוב' : hour < 17 ? 'צהריים טובים' : 'ערב טוב'
  const name = user.name || user.given_name
  const { taken, total, percent } = progress(doses)
  const days = streak(treatments, reports, doses, now)
  return (
    <section className="dashboard-panel welcome" data-sky={hour < 5 || hour >= 22 ? 'night' : hour < 12 ? 'dawn' : hour < 17 ? 'day' : 'dusk'}>
      <svg className="sky-art" aria-hidden="true">
        <circle cx="50%" cy={hour < 12 && hour >= 5 ? '62%' : '40%'} r="36" fill="var(--sun)" />
        <svg width="100%" height="100%" viewBox="0 0 400 150" preserveAspectRatio="none">
          <path d="M0 93C60 54 89 140 149 96S240 128 295 90S355 115 400 80V150H0Z" fill="var(--hill)" opacity=".29"/>
          <path d="M0 119C55 147 87 80 141 115S214 68 270 112S354 78 400 110V150H0Z" fill="var(--hill)" opacity=".36"/>
        </svg>
        <svg width="100%" height="100%" viewBox="0 0 400 150">
        {(hour < 5 || hour >= 22) && <path fill="white" d="M90 20l3 9 9 3-9 3-3 9-3-9-9-3 9-3zM310 38l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM148 70l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>}
        </svg>
      </svg>
      <div className="welcome-name">
        <h2>{t(greeting)}{name && !name.includes('@') && <>, <bdi>{name}</bdi></>}</h2>
        <p>{now.toLocaleDateString(locale(), { dateStyle: 'full' })}</p>
        {children}
      </div>
      <div className="today-ring">
        <div className="ring" style={{ '--angle': (percent ?? 0) * 3.6 + 'deg' }} aria-hidden="true">
          <strong dir="ltr">{percent === null ? '—' : <><Count value={percent}/>%</>}</strong>
        </div>
        <div><strong>{t('התקדמות יומית')}</strong><p>{t('נלקחו')} <bdi>{taken}/{total}</bdi></p></div>
      </div>
      <div className="streak">
        <strong>{t('רצף התמדה')}</strong>
        <p><b><Count value={days}/></b> {t('ימי טיפול')}</p>
      </div>
    </section>
  )
}

export function Comparison({ treatments, reports, now, medicine, monthly }) {
  const periods = comparePeriods(treatments, reports, now, medicine, monthly)
  const [before, current] = periods.map(period => period.percent)
  const delta = current === null || before === null ? null : current - before
  return (
    <section className="comparison">
      <h3>{t('השוואת תקופות')}</h3>
      <p>{t('מספר ימים שווה מתחילת כל תקופה, עד השעה הנוכחית.')}</p>
      {periods.map(({ from, to, percent, taken, due }, index) => (
        <div key={from}>
          <span>{index ? t('תקופה נוכחית') : t('תקופה קודמת')} · <bdi>{from} – {to}</bdi></span>
          <span className="compare-track" aria-hidden="true"><i style={{ width: (percent ?? 0) + '%' }} /></span>
          <strong dir="ltr">{percent === null ? '—' : percent + '%'} ({taken}/{due})</strong>
        </div>
      ))}
      <p role="status">{delta === null ? t('אין מספיק נתונים להשוואה') :
        <>{t('שינוי לעומת התקופה הקודמת ·')} <bdi dir="ltr">{delta > 0 ? '+' : ''}{delta}</bdi> {t('נקודות אחוז')}</>}</p>
    </section>
  )
}

const levels = ['ללא מנות לחישוב', 'ללא נטילות מדווחות', 'דיווח חלקי', 'כל המנות נלקחו']

export function Heatmap({ treatments, reports, now, medicine }) {
  const [selected, setSelected] = useState(null)
  const [offset, setOffset] = useState(0)
  const year = now.getFullYear() + offset
  const days = useMemo(() => yearActivity(year, treatments, reports, now, medicine),
    [year, treatments, reports, now, medicine])
  const day = days.find(row => row.key === selected) ?? days.find(row => row.key === localDate(now)) ?? days.at(-1)
  const scroll = useRef(null)
  const language = locale()
  useEffect(() => {
    const box = scroll.current
    const reveal = () => {
      const cell = box.querySelector('[aria-pressed=true]').getBoundingClientRect()
      const bounds = box.getBoundingClientRect()
      if (cell.left < bounds.left + 5 || cell.right > bounds.right - 5) {
        box.scrollBy({ left: cell.left - bounds.left - bounds.width / 2 })
      }
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(box)
    return () => observer.disconnect()
  }, [day.key, language])
  const fmt = new Intl.DateTimeFormat(locale(), { month: 'short' })
  const detail = row => row.total ? row.taken + '/' + row.total + ' · ' + row.percent + '%' : t(levels[0])
  return (
    <section className="dashboard-panel heatmap">
      <header className="panel-header">
        <h2>{t('מפת חום שנתית')}</h2>
        <div>
          <button className="text-button" onClick={() => setOffset(offset - 1)}>{t('שנה קודמת')}</button>
          <strong>{year}</strong>
          <button className="text-button" disabled={!offset} onClick={() => setOffset(offset + 1)}>{t('שנה הבאה')}</button>
        </div>
      </header>
      <p>{t('לפי התרופה שנבחרה והשנה המוצגת, על בסיס התוכניות הפעילות ודיווחי העבר.')}</p>
      <div className="heat-legend">
        {levels.map((label, level) => <span key={label}><i data-level={level} />{t(label)}</span>)}
      </div>
      <div className="heat-scroll" ref={scroll}>
        <div className="heat-grid">
          {days.map(({ key, day: date, total, taken, percent }, index) => (
            <button type="button" key={key} tabIndex={day.key === key ? 0 : -1}
              style={index === 0 ? { gridRowStart: date.getDay() + 1 } : undefined}
              aria-pressed={day.key === key}
              data-level={!total ? 0 : !taken ? 1 : taken === total ? 3 : 2}
              title={key + ' · ' + detail({ total, taken, percent })}
              aria-label={fmt.format(date) + ' · ' + key + ' · ' + detail({ total, taken, percent })}
              onClick={() => setSelected(key)}
              onKeyDown={event => {
                const sign = locale() === 'en' ? 1 : -1
                const jump = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7 * sign, ArrowRight: 7 * sign }[event.key]
                if (!jump) return
                event.preventDefault()
                if (!days[index + jump]) return
                setSelected(days[index + jump].key)
                event.currentTarget.parentElement.children[index + jump].focus()
              }}>
              {date.getDate() <= 7 && date.getDay() === 0 && <span aria-hidden="true">{fmt.format(date)}</span>}
            </button>
          ))}
        </div>
      </div>
      <p aria-live="polite"><strong>{day.day.toLocaleDateString(locale(), { dateStyle: 'long' })}</strong> · <bdi>{detail(day)}</bdi></p>
    </section>
  )
}
