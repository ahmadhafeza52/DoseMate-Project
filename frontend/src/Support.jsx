import { useState } from 'react'
import { t } from './i18n'
import { archived } from './activity'

export function Archive({ treatments, today, onOpen }) {
  const [query, setQuery] = useState('')
  const entries = treatments.filter(item => archived(item, today) &&
    item.medicineName.toLowerCase().includes(query.trim().toLowerCase()))
  return (
    <section className="dashboard-panel archive">
      <h2>{t('טיפולים שהסתיימו או הושבתו')}</h2>
      <label>{t('חיפוש לפי שם תרופה')}
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      {!entries.length && <p>{query ? t('אין תוצאות מתאימות') : t('הארכיון ריק')}</p>}
      {entries.map(item => (
        <div className="treatment-row" key={item.id}>
          <div>
            <strong><bdi>{item.medicineName}</bdi></strong>
            <span><bdi>{item.startDate}</bdi>{item.endDate && <> – <bdi>{item.endDate}</bdi></>}</span>
          </div>
          <span className="treatment-status">{item.active ? t('הסתיים') : t('טיפול לא פעיל')}</span>
          <button className="text-button" onClick={() => onOpen(item.id)}>{t('פתיחת טיפול')}</button>
        </div>
      ))}
    </section>
  )
}
