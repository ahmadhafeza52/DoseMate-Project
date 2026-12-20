import { useEffect, useState } from 'react'
import { Dialog } from './DashboardDialogs'
import { exampleTreatment } from './exampleTreatment'
import { t } from './i18n'
import Journal from './Journal'
import History from './History'
import { coverage, stockStatus } from './inventory'
import { localDate } from './dailyDoses'
import { accessExpired } from './activity'

const key = 'dosemate:local-demo-links:v2'
const actions = {
  invite: 'הזמנת מלווה', incoming: 'הדמיית הזמנה נכנסת', decide: 'הזמנת ליווי',
  edit: 'עריכת הרשאות', revoke: 'ביטול גישה', cancel: 'ביטול הזמנה',
}
function readLinks() {
  const rows = JSON.parse(localStorage.getItem(key) || '[]')
  if (!Array.isArray(rows) || rows.some(row => !row.id || !row.owner || !row.guest)) throw Error()
  return rows
}
function permissions(row) {
  return [row.view && t('צפייה'), row.alerts && t('התראות')].filter(Boolean).join(' · ')
}

function PatientView({ row, exit, now }) {
  const [page, open] = useState('journal')
  const plan = exampleTreatment
  const statuses = { unknown:'לא הוגדר', ok:'תקין', low:'מלאי נמוך', empty:'אזל המלאי' }
  return <>
    <header className="dashboard-panel dm-box">
      <div className="dm-row"><h2><bdi>{row.owner}</bdi> · {t('צפייה בלבד')}</h2>
        <button className="text-button" onClick={exit}>{t('חזרה לרשימה')}</button></div>
      <div className="dm-tools">{Object.entries({ journal:'יומן נטילה', inventory:'מלאי', history:'היסטוריה ודוחות' }).map(([id,label]) =>
        <button key={id} className="text-button" aria-pressed={page === id} onClick={() => open(id)}>{t(label)}</button>)}</div>
    </header>
    {page === 'journal' && <Journal reports={[]} now={now} treatments={[plan]} />}
    {page === 'inventory' && <section className="dashboard-panel dm-box">
      <h2>{t('מלאי')}</h2>
      <div className="dm-row"><strong>{t(plan.medicineName)}</strong>
        <span>{plan.stock?.quantity ?? '—'} {t(plan.stockUnit)}</span>
        <span>{coverage(plan) == null ? t('אין תחזית') : coverage(plan) + ' ' + t('ימי נטילה')}</span>
        <span className="dm-tag">{t(statuses[stockStatus(plan.stock)])}</span></div>
    </section>}
    {page === 'history' && <History reports={[]} treatments={[plan]} now={now} readOnly />}
  </>
}

export default function Patients({ storageKey, ownEmail, companions, now }) {
  const me = ownEmail.toLowerCase()
  const today = localDate(now)
  const [links, set] = useState(() => {
    try { return storageKey ? readLinks() : [] } catch { return null }
  })
  const [selected, select] = useState('')
  const [modal, open] = useState(null)
  const [error, warn] = useState('')
  const [link, setLink] = useState(() => location.hash.startsWith('#invite/') ? location.hash.slice(8) : '')
  useEffect(() => {
    function refresh(e) {
      if (e.key && e.key !== key) return
      try { set(readLinks()) } catch { set(null) }
    }
    function hash() { setLink(location.hash.startsWith('#invite/') ? location.hash.slice(8) : '') }
    if (storageKey) window.addEventListener('storage', refresh)
    window.addEventListener('hashchange', hash)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('hashchange', hash)
    }
  }, [storageKey])
  if (!links) return <section className="dashboard-panel" role="alert">{t('טעינת הנתונים נכשלה')}
    <button className="text-button" onClick={() => location.reload()}>{t('ניסיון חוזר')}</button></section>
  const mine = links.filter(row => (companions ? row.owner : row.guest) === me)
  const current = mine.find(row => row.id === selected && row.active && row.view && !accessExpired(row,today))
  const invitation = !companions && link && mine.find(row => row.id === link && !row.active && !accessExpired(row,today))
  const action = invitation ? 'decide' : modal?.action
  const person = invitation || mine.find(row => row.id === modal?.id)
  const adding = ['invite','incoming'].includes(action)
  const editing = adding || action === 'edit'
  function close() {
    open(null)
    warn('')
    if (link) { setLink(''); location.hash = 'patients' }
  }
  function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const view = data.has('view')
    const alerts = data.has('alerts')
    const until = data.get('until') || ''
    const date = localDate(new Date())
    if (editing && accessExpired({until},date)) return warn('בחרו תאריך מהיום והלאה')
    if (editing && !view && !alerts) return warn('יש לבחור לפחות הרשאה אחת.')
    try {
      let next = readLinks()
      if (adding) {
        const address = data.get('email').trim().toLowerCase()
        if (address === me) return warn('יש להזין כתובת שונה מכתובת החשבון שלך.')
        const [owner,guest] = companions ? [me,address] : [address,me]
        if (next.some(row => row.owner === owner && row.guest === guest)) return warn('הכתובת כבר מופיעה ברשימה.')
        next.push({ id:crypto.randomUUID(), owner, guest, view, alerts, until, active:false })
      } else {
        const row = next.find(entry => entry.id === person.id)
        if (!row || (companions ? row.owner : row.guest) !== me || row.active !== person.active) {
          set(next)
          close()
          return
        }
        if (action === 'edit' && companions && row.active) Object.assign(row,{view,alerts,until})
        else if (action === 'decide' && !companions && !row.active && event.nativeEvent.submitter?.value === 'accept') {
          if (accessExpired(row,date)) return warn('פג תוקף')
          row.active = true
        }
        else next = next.filter(entry => entry.id !== row.id)
      }
      localStorage.setItem(key,JSON.stringify(next))
      set(next)
      close()
    } catch { warn('השמירה נכשלה') }
  }
  const button = (action,id) => <button className="text-button" onClick={() => open({ action,id })}>{t(actions[action])}</button>
  const notice = <p className="dm-tag">{t('הדמיה בדפדפן זה בלבד. השתמשו בכתובות בדיקה. מוצג רק טיפול הדוגמה.')}</p>
  if (selected) return <>{notice}{current ? <PatientView row={current} now={now} exit={() => select('')} /> :
    <div className="dashboard-panel dm-box" role="alert">{t('אין הרשאת צפייה למטופל זה')}
      <button className="text-button" onClick={() => select('')}>{t('חזרה לרשימה')}</button></div>}</>
  return <section className="dashboard-panel dm-box">
    {notice}
    {storageKey && me && button(companions ? 'invite' : 'incoming')}
    {link && !invitation && <div role="alert">{t('ההזמנה אינה זמינה לחשבון זה')} <button className="text-button" onClick={close}>{t('חזרה לרשימה')}</button></div>}
    {!mine.length && <p>{t('אין קשרי ליווי או הזמנות')}</p>}
    {mine.map(row => <article key={row.id} className="dm-row">
      <div><strong><bdi>{companions ? row.guest : row.owner}</bdi></strong>
        <p>{t(accessExpired(row,today) ? 'פג תוקף' : row.active ? 'פעיל' : 'ממתין לאישור')} · {permissions(row)}</p>
        <small>{row.until ? <>{t('בתוקף עד וכולל')} <bdi>{row.until}</bdi></> : t('ללא הגבלת זמן')}</small></div>
      <div className="dm-tools">
        {companions ? <>
          {row.active ? button('edit',row.id) : !accessExpired(row,today) && <a className="text-button" href={'#invite/'+row.id}>{t('קישור להזמנה')}</a>}
          {button(row.active ? 'revoke' : 'cancel',row.id)}
        </> : accessExpired(row,today) ? t('ללא גישת צפייה') : !row.active ? button('decide',row.id) : row.view
          ? <button className="add-treatment-button" onClick={() => select(row.id)}>{t('צפייה בפרטים')}</button>
          : t('ללא גישת צפייה')}
      </div>
    </article>)}
    {action && (person || adding) && <Dialog title={t(actions[action])} onClose={close}>
      <form className="dm-box" onSubmit={submit}>
        {adding ? <label>{t('כתובת דוא״ל')}<input required name="email" type="email" dir="ltr" maxLength={254}/></label>
          : <strong><bdi>{companions ? person.guest : person.owner}</bdi> · {permissions(person)}</strong>}
        {editing && <>
          <label><input type="checkbox" name="view" defaultChecked={person?.view ?? true}/>{t('צפייה')}</label>
          <label><input type="checkbox" name="alerts" defaultChecked={person?.alerts}/>{t('התראות')}</label>
          <label>{t('בתוקף עד וכולל')}
            <input type="date" name="until" min={today} defaultValue={person?.until || ''} />
          </label>
          <small>{t('השאירו ריק לגישה ללא הגבלת זמן')}</small>
        </>}
        {!editing && <p>{person.until ? <>{t('בתוקף עד וכולל')} <bdi>{person.until}</bdi></> : t('ללא הגבלת זמן')}</p>}
        {error && <p role="alert">{t(error)}</p>}
        <div className="dm-tools">
          <button className="add-treatment-button" value="accept" disabled={action === 'decide' && accessExpired(person,today)}>{t(action === 'decide' ? 'קבלת הזמנה' : editing ? 'שמירה' : 'אישור הפעולה')}</button>
          {action === 'decide' && <button className="text-button" value="reject">{t('דחייה')}</button>}
          <button type="button" className="text-button" onClick={close}>{t('ביטול')}</button>
        </div>
      </form>
    </Dialog>}
  </section>
}
