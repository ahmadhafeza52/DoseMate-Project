import { useEffect, useRef, useState } from 'react'
import DashboardIcon from './DashboardIcon'
import { t } from './i18n'

export default function AccountMenu({ photo, letter, onEdit, onBackup, onLogout }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const trigger = useRef(null)
  useEffect(() => {
    if (!open) return
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])
  function choose(action) {
    trigger.current.focus()
    setOpen(false)
    action()
  }
  return (
    <div className="account-menu" ref={root} onKeyDown={event => {
      if (event.key === 'Escape') choose(() => {})
    }}>
      <button className="user-avatar" ref={trigger} aria-label={t('תפריט פרופיל')} aria-expanded={open}
        onClick={() => setOpen(!open)}>
        {photo ? <img src={photo} alt="" /> : letter}
      </button>
      {open && <div className="account-actions">
        <button onClick={() => choose(onEdit)}><DashboardIcon name="companions" />{t('עריכת פרופיל')}</button>
        <button onClick={() => choose(onBackup)}><DashboardIcon name="archive" />{t('גיבוי מוצפן')}</button>
        <button onClick={() => choose(onLogout)}><DashboardIcon name="logout" />{t('התנתקות')}</button>
      </div>}
    </div>
  )
}
