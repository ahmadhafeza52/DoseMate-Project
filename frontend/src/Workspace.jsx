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

export function LanguagePicker({ onLanguage, compact = false }) {
  return (
    <label className={compact ? "theme-toggle language-button" : "language-picker"} title={t("שפה")}>
      {compact ? <DashboardIcon name="language"/> : t("שפה")}
      <select aria-label={t("שפה")} value={locale()} onChange={event => onLanguage(event.target.value)}>
        <option lang="he" value="he">{t("עברית")}</option>
        <option lang="ar" value="ar">العربية</option>
        <option lang="en" value="en">English</option>
      </select>
    </label>
  )
}
