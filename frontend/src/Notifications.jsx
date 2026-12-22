import { useState } from 'react'
import { t } from './i18n'
import './Notifications.css'
import EmailReminderSettings from './EmailReminderSettings'

export default function Notifications({ alerts, read, owner, onRead, onDismiss, onReport, onInventory, onDetails, lead, onLead }) {
  const [filter, setFilter] = useState('all')
  const [category, setCategory] = useState('all')
  const labels = { pending: t('טרם דווח'), reminder: t('תזכורות לפני נטילה'), stock: t('התראות מלאי'), renewal:t('תזכורת לחידוש מרשם') }
  const visible = alerts.filter(({ type, key }) =>
    (category === 'all' || category === type) && (filter === 'all' || read.has(key) === (filter === 'read')))
  const [checked, select] = useState([])
  const selected = visible.filter(alert => checked.includes(alert.key)).map(alert => alert.key)
  const unread = alerts.filter(alert => !read.has(alert.key))
  return (
    <section className="notifications" aria-label={t('התראות פעילות')}>
      <EmailReminderSettings owner={owner} />
      <section className="dashboard-panel inbox">
        <header className="panel-header">
          <div>
            <h2>{t('מרכז התראות')}</h2>
            <p role="status">{t('לא נקראו')} · {unread.length} / {alerts.length}</p>
          </div>
          <button className="text-button" disabled={!unread.length}
            onClick={() => onRead(alerts.map(alert => alert.key))}>{t('סימון הכול כנקרא')}</button>
        </header>
        <div className="inbox-filters">
          <div className="treatment-filters" role="group" aria-label={t('מצב קריאה')}>
            {Object.entries({ all: t('הכול'), unread: t('לא נקראו'), read: t('נקראו') }).map(([id, name]) =>
              <button key={id} aria-pressed={filter === id} onClick={() => {select([]);setFilter(id)}}>{name}</button>)}
          </div>
          <select aria-label={t('סוג התראה')} value={category} onChange={event => {select([]);setCategory(event.target.value)}}>
            <option value="all">{t('כל הסוגים')}</option>
            {Object.entries(labels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        {!!visible.length && <div className="dm-tools bulk-alerts">
          <label><input type="checkbox" checked={selected.length === visible.length}
            onChange={e => select(e.target.checked ? visible.map(row => row.key) : [])}/>{t('בחירת הכול')} ({selected.length})</label>
          {selected.length > 0 && <>
            <button className="text-button" onClick={() => {onRead([...read,...selected]);select([])}}>{t('סימון כנקרא')}</button>
            <button className="text-button" onClick={() => {onDismiss(selected);select([])}}>{t('הסרת התראות')}</button>
          </>}
        </div>}
        {!visible.length && <p role="status">{alerts.length ? t('אין תוצאות מתאימות') : t('אין כרגע התראות פעילות.')}</p>}
        {visible.map(({ key, type, dose, item, expired }) => (
          <article className="notification-row" key={key} data-unread={!read.has(key)}>
            {dose ? <time className="notice-time" dir="ltr">{dose.time}</time> :
              type === 'renewal' ? <span className="notice-time">{t(expired ? 'פג תוקף' : 'תזכורת לחידוש מרשם')}</span> :
              <span className={item.stock.quantity ? 'stock-badge low' : 'stock-badge empty'}>
                {item.stock.quantity ? t('מלאי נמוך') : t('אזל המלאי')}
              </span>}
            <div>
              <h3><label><input type="checkbox" checked={checked.includes(key)}
                onChange={e => select(e.target.checked ? [...checked,key] : checked.filter(id => id !== key))}/>
                <bdi>{dose ? dose.medicine : item.medicineName}</bdi></label></h3>
              {dose ? <p>{labels[type]} · <bdi>{dose.date}</bdi> · {dose.quantity} <bdi>{dose.unit}</bdi></p>
                : type === 'renewal' ? <p>{t('תוקף המרשם')} · <bdi>{item.renewal.expiry}</bdi></p>
                : <p>{t('במלאי:')} {item.stock.quantity} <bdi>{item.stockUnit}</bdi> {t('· סף התראה:')} {item.stock.threshold}</p>}
            </div>
            <button className="text-button read-action" onClick={() => onRead(read.has(key)
              ? [...read].filter(id => id !== key) : [...read, key])}>
              {read.has(key) ? t('סימון כלא נקרא') : t('סימון כנקרא')}
            </button>
            <button className="text-button" onClick={() => onDetails(dose ? dose.treatmentId : item.id)}>{t('פרטי טיפול')}</button>
            {type === 'pending' && <button className="report-button" onClick={() => onReport(dose)}>{t('דיווח נטילה')}</button>}
            {type === 'stock' && <button className="add-treatment-button" onClick={onInventory}>{t('לניהול המלאי')}</button>}
          </article>
        ))}
      </section>
      <section className="dashboard-panel reminder-settings">
        <h2>{t("תזכורות לפני נטילה")}</h2>
        <label>{t("הצגת תזכורת באתר")}
          <select value={lead} onChange={event => onLead(Number(event.target.value))}>
            <option value="0">{t("כבוי")}</option>
            {[5, 15, 30, 60].map(value => <option key={value} value={value}>{value} {t("דקות לפני המועד")}</option>)}
          </select>
        </label>
        <p>{t("התזכורות מוצגות כשהאתר פתוח, לפי השעה במכשיר.")}</p>
      </section>
    </section>
  )
}
