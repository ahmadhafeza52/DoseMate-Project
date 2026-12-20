import { useEffectEvent, useEffect, useState, useSyncExternalStore } from 'react'
import DashboardIcon from './DashboardIcon'
import { stockUnitLabel } from './inventory'
import { t } from './i18n'
import './AlertToast.css'

function subscribe(listener) {
  const observer = new MutationObserver(listener)
  observer.observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['open']})
  document.addEventListener('visibilitychange',listener)
  return () => {
    observer.disconnect()
    document.removeEventListener('visibilitychange',listener)
  }
}

const blocked = () => document.hidden || !!document.querySelector('dialog[open]')
const icons = {stock:'inventory', pending:'clock', reminder:'notifications', renewal:'calendar'}

function Message({ alert, dismiss, onOpen }) {
  const [paused, pause] = useState(false)
  const {type, item, dose, expired} = alert
  const expire = useEffectEvent(dismiss)
  useEffect(() => {
    if (paused) return
    const timer = setTimeout(expire,5000)
    return () => clearTimeout(timer)
  }, [paused])

  const title = dose ? (type === 'pending' ? 'טרם דווח' : 'תזכורת למנה הקרובה')
    : type === 'stock' ? (item.stock.quantity ? 'מלאי נמוך' : 'אזל המלאי')
    : expired ? 'פג תוקף' : 'תזכורת לחידוש מרשם'
  return <div className="alert-toast" data-type={type}
    onMouseEnter={() => pause(true)} onMouseLeave={() => pause(false)}
    onFocus={() => pause(true)} onBlur={() => pause(false)}>
    <button type="button" className="toast-body" onClick={onOpen} title={t('מרכז התראות')}>
      <span className="toast-icon"><DashboardIcon name={icons[type]}/></span>
      <span className="toast-copy">
        <strong>{t(title)}</strong>
        <span><bdi>{dose ? dose.medicine : item.medicineName}</bdi> · {dose ?
          <bdi dir="ltr">{dose.time}</bdi> : type === 'stock' ?
          <>{t('במלאי:')} {item.stock.quantity} <bdi>{stockUnitLabel(item.stockUnit)}</bdi></> :
          <bdi dir="ltr">{item.renewal.expiry.split('-').reverse().join('.')}</bdi>}
        </span>
      </span>
    </button>
    <button type="button" className="toast-close" aria-label={t('סגירה')} onClick={dismiss}>
      <DashboardIcon name="close"/>
    </button>
  </div>
}

export default function AlertToast({ alerts, read, onOpen }) {
  const hidden = useSyncExternalStore(subscribe,blocked)
  const [shown, setShown] = useState([])
  const [current, select] = useState(null)
  const active = alerts.find(row => row.key === current && !read.has(row.key))
  const next = active ?? alerts.find(row => !read.has(row.key) && !shown.includes(row.key))
  if (current !== (next?.key ?? null)) select(next?.key ?? null)
  if (shown.some(key => !alerts.some(row => row.key === key))) {
    setShown(shown.filter(key => alerts.some(row => row.key === key)))
  }
  return <div aria-live="polite" aria-atomic="true">
    {!hidden && next && <Message key={next.key} alert={next} onOpen={() => {
      setShown(alerts.map(row => row.key))
      select(null)
      onOpen()
    }} dismiss={() => {
      setShown(previous => [...previous,next.key])
      select(null)
    }}/>}
  </div>
}
