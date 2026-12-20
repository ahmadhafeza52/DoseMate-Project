import { useEffect, useRef, useState } from 'react'
import DashboardIcon from './DashboardIcon'
import { t, locale } from './i18n'

export function Search({ pages, treatments, onDetails, onNavigate, onOpen }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const field = useRef(null)
  const trigger = useRef(null)
  const form = useRef(null)
  function onClose() {
    setOpen(false)
    setQuery('')
  }
  useEffect(() => {
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK' && !document.querySelector('dialog[open]')) {
        event.preventDefault()
        if (field.current) field.current.select()
        else trigger.current.click()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  useEffect(() => {
    if (!open) return
    field.current.focus()
    function dismiss(event) {
      if (event.target.closest?.('.language-control')) return
      if (!form.current?.contains(event.target)) onClose()
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])
  const matches = value => value.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
  const results = treatments.filter(item => matches(item.medicineName) || (query.trim() && matches(item.instructions)))
  const screens = pages.filter(page => matches(page.label))
  return (
    <form ref={form} role="search" className="header-search" onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
          trigger.current.focus()
        }
      }} onSubmit={event => {
        event.preventDefault()
        if (query.trim()) event.currentTarget.querySelector('.search-list button')?.click()
      }}>
      <button ref={trigger} type="button" className="theme-toggle quick-search"
        aria-expanded={open} aria-controls="search-field" aria-keyshortcuts="Control+k Meta+k"
        aria-label={open ? t('סגירת החיפוש') : t('חיפוש באתר')} title={open ? 'Esc' : 'Ctrl + K'}
        onClick={() => {
          if (open) return onClose()
          onOpen()
          setOpen(true)
        }}>
        <DashboardIcon name={open ? 'close' : 'search'} />
      </button>
      <div id="search-field" className="search-field">
        {open && <input type="text" inputMode="search" role="searchbox" ref={field} dir="auto" value={query}
          placeholder={t('תרופות, טיפולים ומסכים')} aria-label={t('חיפוש באתר')}
          onChange={event => setQuery(event.target.value)} />}
      </div>
      {open && query.trim() && <div className="search-results">
        <p role="status">{!results.length && !screens.length ? t("אין תוצאות מתאימות") : (results.length + screens.length) + ' ' + t('תוצאות')}</p>
        <div className="search-list">
          {results.map(item => <button type="button" key={item.id} onClick={() => { onClose(); onDetails(item.id) }}>
            <bdi>{item.medicineName}</bdi><small>{item.active ? t("טיפול פעיל") : t("טיפול לא פעיל")} · <bdi>{item.doseTimes.join(', ')}</bdi></small>
          </button>)}
          {screens.map(page => <button type="button" key={page.id} onClick={() => { onClose(); onNavigate(page.id) }}>
            <DashboardIcon name={page.id} />{page.label}
          </button>)}
        </div>
      </div>}
    </form>
  )
}

const languages = { he:'עברית', en:'English', ar:'العربية' }

export function LanguagePicker({ onLanguage, compact = false }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  const current = locale()
  useEffect(() => {
    if (!open) return
    function close(event) {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown',close)
    return () => document.removeEventListener('pointerdown',close)
  }, [open])

  function dismiss() {
    setOpen(false)
    trigger.current.focus()
  }

  return <div ref={root} className={compact ? 'language-control' : 'language-control language-picker'}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    onKeyDown={event => { if (event.key === 'Escape') dismiss() }}>
    <button type="button" ref={trigger} className="theme-toggle language-button"
      title={t('שפה')} aria-label={t('שפה') + ' · ' + languages[current]} aria-expanded={open}
      onClick={() => setOpen(!open)}>
      <bdi dir="ltr">{current.toUpperCase()}</bdi>
      <svg width="10" height="7" viewBox="0 0 10 7" aria-hidden="true">
        <path d="M1 1.5 5 5.5 9 1.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
      </svg>
    </button>
    {open && <div className="language-options" role="group" aria-label={t('שפה')}>
      {Object.entries(languages).map(([code, name]) =>
        <button type="button" key={code} title={name} aria-label={name} aria-pressed={code === current}
          onClick={() => { dismiss(); onLanguage(code) }}>{code.toUpperCase()}</button>)}
    </div>}
  </div>
}
