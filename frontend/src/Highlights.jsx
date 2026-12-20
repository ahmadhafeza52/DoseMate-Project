import { stockUnitLabel } from './inventory.js'
import { useEffect, useRef, useState } from 'react'
import { t, locale } from './i18n'
import { remaining } from './highlights.js'
import './Highlights.css'


export function Island({ doses, onDetails, setNow }) {
  const [open, toggle] = useState(false)
  const [clock, tick] = useState(() => new Date().getTime())
  const box = useRef(null)
  const at = doses[0].at
  useEffect(() => {
    function refresh() {
      const current = new Date()
      tick(current.getTime())
      if (current.getTime() >= at) setNow(current)
    }
    const timer = setInterval(refresh, 1000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [at, setNow])
  useEffect(() => {
    if (!open) return
    const close = event => { if (!box.current?.contains(event.target)) toggle(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  return <aside className="dose-island" ref={box} data-open={open}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) toggle(false) }}
    onKeyDown={e => {
      if (e.key === 'Escape') { toggle(false); box.current.firstElementChild.focus() }
    }}>
    <button className="island-toggle" aria-expanded={open} onClick={() => toggle(!open)}>
      <i aria-hidden="true"/>{t('מנה קרובה')}
      <bdi role="timer" dir="ltr">{remaining(at-clock)}</bdi>
      <svg width="15" height="10" viewBox="0 0 16 10" aria-hidden="true"><path d="M2 2l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2"/></svg>
    </button>
    {open && <div className="island-body">
      <strong>{new Date(at).toLocaleDateString(locale(), {dateStyle:'medium'})} · <bdi>{doses[0].time}</bdi></strong>
      {doses.map(dose => <button key={dose.id} onClick={() => { toggle(false); onDetails(dose.treatmentId) }}>
        <span><bdi>{dose.medicine}</bdi> · {dose.quantity} {stockUnitLabel(dose.unit)}</span>
        <small>{t('פרטי טיפול')}</small>
      </button>)}
    </div>}
  </aside>
}

export function Renewal({ treatment, save }) {
  const saved = treatment.renewal
  const [expiry, change] = useState(saved?.expiry ?? '')
  const [advance, lead] = useState(saved?.advance ?? 7)
  return <form className="dashboard-panel rx-renew" onSubmit={e => {
    e.preventDefault()
    save({ ...treatment, renewal:{ expiry, advance } })
  }}>
    <h3>{t('תזכורת לחידוש מרשם')}</h3>
    <p>{saved ? t('תוקף המרשם') + ' · ' + saved.expiry + ' · ' + saved.advance + ' ' + t('ימים מראש') : t('התזכורת תופיע במרכז ההתראות באתר.')}</p>
    <div className="dm-tools">
      <label>{t('תוקף המרשם')}<input type="date" required value={expiry} onChange={e => change(e.target.value)} /></label>
      <label>{t('ימים מראש')}<select value={advance} onChange={e => lead(Number(e.target.value))}>
        {[1,3,7,14,30].map(n => <option key={n}>{n}</option>)}
      </select></label>
      <button className="add-treatment-button" disabled={saved?.expiry === expiry && saved.advance === advance}>{t('שמירה')}</button>
      {saved && <button type="button" className="text-button" onClick={() => {
        save({ ...treatment, renewal:undefined })
        change('')
      }}>{t('הסרת תזכורת')}</button>}
    </div>
  </form>
}
