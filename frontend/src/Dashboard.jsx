import { care, attachStock, storeStock } from './careApi'
import { fetchAuthSession } from 'aws-amplify/auth'
import { issuer, clientId } from './amplifyConfig'
import { treatmentApi, mergePlans } from './treatmentApi'
import { useAccountCheck } from './useAccountCheck'
import { prescriptionFiles } from './prescriptionStore'
import { Directions, Frequency } from './Directions'
import { useEffect, useRef, useState } from 'react'
import { dailyDoses, localDate, recordDose, remindersFor } from './dailyDoses'
import { loadTreatments, saveTreatments } from './treatmentStorage'
import Journal from './Journal'
import Calendar, { Timeline } from './Calendar'
import { Search, LanguagePicker } from './Workspace'
import { direction, t, locale } from './i18n'
import './Workspace.css'
import DashboardIcon from './DashboardIcon'
import { readAvatar } from './avatar'
import './Features.css'
import History from './History'
import Notifications from './Notifications'
import { Dialog, ProfileDialog, DoseDialog, LogoutDialog } from './DashboardDialogs'
import CreateTreatment from './CreateTreatment'
import TreatmentDetails from './TreatmentDetails'
import TreatmentStatus from './TreatmentStatus'
import Inventory, { StockEditor } from './Inventory.jsx'
import { needsRestock, inventoryGroups, sharedInventory, stockKey, updateStock } from './inventory'
import { archived, buildAlerts } from './activity'
import AccountMenu from './AccountMenu'
import { Welcome } from './Progress'
import { Archive } from './Support'
import './Activity.css'
import { Island } from './Highlights.jsx'
import { nextDoses, renewals } from './highlights.js'
import './Personal.css'
import QuickActions, { Count } from './QuickActions'

const screenTitles = {
  archive: 'ארכיון טיפולים',
  calendar: 'לוח שנה',
  notifications: 'התראות',
  history: 'היסטוריה ודוחות',
  inventory: 'מלאי תרופות',
  dashboard: 'הטיפול שלי',
  journal: 'יומן נטילה',
  'create-treatment': 'הוספת טיפול',
  treatment: 'פרטי טיפול ומרשמים',
}

const cloudApi = treatmentApi({
  base: import.meta.env.VITE_API_BASE_URL, session: fetchAuthSession, issuer, clientId,
})

function Dashboard({ onNavigate, onLogout, onSaveProfile, user, screen = 'dashboard', language, onLanguage }) {
  const [message, setMessage] = useState('')
  const connection = useAccountCheck(user.id)
  const prefsKey = 'dosemate:prefs:' + user.id
  const [prefs, setPrefs] = useState(() => {
    let saved
    try { saved = JSON.parse(localStorage.getItem(prefsKey)) } catch { saved = null }
    return {
      view: saved?.view === 'timeline' ? 'timeline' : 'table',
      size: ['large', 'larger'].includes(saved?.size) ? saved.size : 'normal',
      compact: saved?.compact === true,
      gallery: !!saved?.gallery,
    }
  })
  function changePref(field, value) {
    const updated = { ...prefs, [field]: value }
    setPrefs(updated)
    try { localStorage.setItem(prefsKey, JSON.stringify(updated)) }
    catch { setMessage(t("ההעדפה השתנתה אך לא נשמרה בדפדפן.")) }
  }
  const storageKey = import.meta.env.DEV && user?.id
    ? `dosemate:demo:v1:${user.id}`
    : null
  const [fileAccount] = useState(() => storageKey || new Map())
  const [snapshot, setSnapshot] = useState(() => loadTreatments(storageKey))
  const [balances, setBalances] = useState([])
  const [sync, setSync] = useState('loading')
  const [reload, setReload] = useState(0)
  const [notice, setNotice] = useState('')
  const writing = useRef(false)
  const [savingPlan, setSavingPlan] = useState(false)
  const ready = sync === 'ready' && connection.status === 'verified'
  useEffect(() => {
    if (connection.status !== 'verified') return
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 20000)
    let disposed = false
    Promise.all([
      cloudApi.list(user.id,controller.signal),
      care(user.id,'/inventory','GET',null,controller.signal),
      care(user.id,'/care','GET',null,controller.signal),
    ]).then(([remote, {inventory:rows}, {reports:logs,preferences}]) => {
      if (disposed) return
      const ids = new Set(logs.map(row => row.id))
      setBalances(rows)
      setSnapshot(current => ({
        ...current,
        treatments:attachStock(mergePlans(current.treatments, remote),rows),
        reports:[...logs,...(current.reports || []).filter(r=>!r.version && !ids.has(r.id))],
        ...(preferences ? {lead:preferences.lead,readAlerts:preferences.readAlerts,
          dismissed:preferences.dismissed} : {}),
        preferencesVersion:preferences?.version || 0,
      }))
      setMessage('')
      setSync('ready')
    }).catch(() => { if (!disposed) setSync('error') })
      .finally(() => clearTimeout(timer))
    return () => { disposed = true; clearTimeout(timer); controller.abort() }
  }, [user.id, connection.status, reload])
  const { treatments, selectedId, storageError, reports = [] } = snapshot
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const refresh = () => setNow(new Date())
    const timer = setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  const doses = dailyDoses(treatments, reports, now)
  const next = nextDoses(treatments, reports, now)
  const upcoming = next[0]
  const pending = doses.filter(dose => dose.type === 'pending')
  const today = localDate(now)
  const inventory = inventoryGroups(treatments, today)
  const lowStock = inventory.filter(needsRestock)
  const lead = snapshot.lead ?? 15
  const reminders = remindersFor(treatments, reports, now, lead)
  const generated = [...buildAlerts(pending, reminders, lowStock), ...renewals(treatments, now)]
  const dismissed = (snapshot.dismissed ?? []).filter(key => generated.some(alert => alert.key === key))
  const alerts = generated.filter(alert => !dismissed.includes(alert.key))
  const read = new Set(snapshot.readAlerts ?? [])
  const unread = alerts.filter(alert => !read.has(alert.key))
  const notificationCount = unread.length
  const nextReminder = unread.find(alert => alert.type === 'reminder')?.dose
  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), message.previous ? 10000 : 4500)
    return () => clearTimeout(timer)
  }, [message])

  function persist(next, feedback = '', undoable = true) {
    const storageError = !saveTreatments(storageKey, next)
    if (storageError) {
      setMessage(t('השמירה נכשלה'))
      return false
    }
    setSnapshot({ ...next, storageError })
    setMessage(storageError ? '' : feedback && undoable
      ? { previous:snapshot, ...(typeof feedback === 'string' ? { text:feedback } : feedback) }
      : feedback)
    return !storageError
  }
  function undo() {
    const previous = message.previous
    if (!persist(previous, t('הפעולה בוטלה'), false)) {
      setMessage(t('השמירה נכשלה'))
      return
    }
    setFilter('all')
    if (screen === 'treatment' && previous.selectedId !== selectedId) onNavigate('dashboard')
  }
  function commit(items, id, nextReports = reports, nextLead = lead, feedback = '') {
    const readAlerts = alerts.filter(alert => read.has(alert.key)).map(alert => alert.key)
    return persist({ ...snapshot, treatments: items, selectedId: id, reports: nextReports, lead: nextLead, readAlerts, dismissed }, feedback)
  }
  async function saveCloud(action) {
    if (!ready || writing.current) {
      setNotice('יש להמתין לסיום הסנכרון.')
      return false
    }
    writing.current = true
    setSavingPlan(true)
    setNotice('')
    try {
      const {next, feedback, row} = await action()
      if (row) setBalances(list => [...list.filter(x=>x.inventoryId !== row.inventoryId),row])
      const failed = !saveTreatments(storageKey,next)
      setSnapshot({...next,storageError:failed})
      setMessage(t(feedback))
      return true
    } catch (error) {
      const text = error.status === 409 ? 'הנתונים השתנו. יש לרענן את הדף לפני שמירה נוספת.' :
        error.status === 400 ? 'בדקו את הכמות, תאריך הדיווח והשעה.' :
        'לא ניתן לאמת את השמירה בענן. רעננו את העמוד לפני ניסיון נוסף.'
      setNotice(text)
      return false
    } finally { writing.current=false; setSavingPlan(false) }
  }

  function saveStock(id, input) {
    const plan = treatments.find(p=>p.id===id)
    if (!plan) return false
    if (!treatments.some(p => p.cloud && stockKey(p) === stockKey(plan))) {
      const local = {quantity:input.quantity,threshold:input.threshold,version:input.version}
      return commit(updateStock(treatments,id,local),selectedId,reports,lead,t('השינוי נשמר במכשיר זה בלבד'))
    }
    return saveCloud(async () => {
      const row = await storeStock(user.id,plan,input)
      const stock = attachStock([plan],[row])[0].stock
      return {row, next:{...snapshot,treatments:updateStock(treatments,id,stock)},feedback:'המלאי עודכן'}
    })
  }

  function savePreferences(changes) {
    return saveCloud(async () => {
      const data = await care(user.id,'/notifications','PUT',{
        lead,readAlerts:[...read],dismissed,...changes,version:snapshot.preferencesVersion || 0,
      })
      return {next:{...snapshot,lead:data.lead,readAlerts:data.readAlerts,
        dismissed:data.dismissed,preferencesVersion:data.version},feedback:'העדפות ההתראות נשמרו'}
    })
  }
  function markRead(keys) {
    return savePreferences({readAlerts:[...new Set(keys)]})
  }
  const [profileOpen, setProfileOpen] = useState(false)
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  function toggleTheme(event) {
    const theme = dark ? 'light' : 'dark'
    const root = document.documentElement
    const origin = event.currentTarget.getBoundingClientRect()
    const apply = () => { root.dataset.theme = theme }
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      root.style.setProperty('--theme-x', origin.left + origin.width/2 + 'px')
      root.style.setProperty('--theme-y', origin.top + origin.height/2 + 'px')
      document.startViewTransition(apply)
    } else apply()
    setDark(!dark)
    try {
      localStorage.setItem('dosemate:theme', theme)
    } catch {
      setMessage(t("התצוגה השתנתה, אך לא ניתן לשמור את ההעדפה בדפדפן"))
    }
  }
  const avatarKey = user.id && `dosemate:avatar:${user.id}`
  const [photo, setPhoto] = useState(() => avatarKey ? readAvatar(avatarKey) : '')
  function savePhoto(value) {
    if (avatarKey) {
      if (value) localStorage.setItem(avatarKey, value)
      else localStorage.removeItem(avatarKey)
    }
    setPhoto(value)
  }
  useEffect(() => {
    document.title = t(screenTitles[screen] ?? screenTitles.dashboard) + ' | DoseMate'
    window.scrollTo(0, 0)
  }, [screen, language])
  const [logoutOpen, setLogoutOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [reporting, setReporting] = useState(null)
  async function confirmDose(type, reason='', note='') {
    const plan = treatments.find(p=>p.id===reporting.treatmentId)
    if (reporting.version || (plan?.cloud && !reporting.reportedAt)) {
      if (plan?.stock && !plan.stock.inventoryId && type === 'done') {
        setReporting(null)
        setNotice('המלאי עדיין מקומי. שמרו את הכמות במסך המלאי לפני הדיווח.')
        return
      }
      const dose = reporting
      setReporting(null)
      return saveCloud(async () => {
        const {report,stock} = await care(user.id,'/dose-logs','PUT',{
          date:dose.date,time:dose.time,treatmentId:dose.treatmentId,
          type,reason,note,version:dose.version || 0,
        })
        const remaining=reports.filter(r=>r.id!==dose.id)
        const rows=stock ? [...balances.filter(x=>x.inventoryId!==stock.inventoryId),stock] : balances
        return {row:stock,feedback:report?'יומן הנטילות עודכן':'הדיווח בוטל',
          next:{...snapshot,treatments:attachStock(treatments,rows),
            reports:report?[report,...remaining]:remaining}}
      })
    }
    if (plan?.stock?.inventoryId) {
      setReporting(null)
      setNotice('דיווח ישן או טיפול מקומי אינו יכול לעדכן מלאי בענן.')
      return
    }
    const current = new Date()
    setNow(current)
    const result = recordDose(treatments, reports, reporting.id, current, type, reason, !!reporting.reportedAt, note)
    setReporting(null)
    if (result) commit(result.treatments, selectedId, result.reports, lead,
      type === 'done' && reporting.type !== 'done'
        ? { taken: reporting.id, text: 'הנטילה נרשמה' }
        : type === 'undo' ? t("הדיווח בוטל") : t("יומן הנטילות עודכן"))
    else setMessage(t("המנה אינה זמינה עוד לדיווח"))
  }
  const [filter, setFilter] = useState('all')
  const visibleTreatments = treatments.filter(item =>
    filter === 'all' || archived(item, today) === (filter === 'inactive')
  )
  const selectedTreatment = treatments.find(item => item.id === selectedId)
  const [stockPrompt, setStockPrompt] = useState(null)
  if (stockPrompt && screen !== 'treatment') setStockPrompt(null)
  const [returnPage, setReturnPage] = useState('dashboard')

  function openTreatment(id, items = treatments) {
    setReturnPage(screen === 'archive' ? 'archive' : 'dashboard')
    commit(items, id)
    onNavigate?.('treatment')
  }

  async function writePlan(plan, creating, files = []) {
    if (!ready || writing.current) return false
    writing.current = true
    setSavingPlan(true)
    setNotice('')
    try {
      const result = creating ? await cloudApi.create(user.id, plan) : await cloudApi.update(user.id, plan)
      const item = {...result, cloud:true}
      if (!creating && plan.devicePaused) Object.assign(item, {active:false, devicePaused:true})
      if (!creating && plan.stock) item.stock = plan.stock
      const rows = creating ? [...treatments, item] : treatments.map(p => p.id === item.id ? item : p)
      const next = {...snapshot, treatments:attachStock(sharedInventory(rows),balances), selectedId:item.id}
      const failed = !saveTreatments(storageKey, next)
      setSnapshot({...next, storageError:failed})
      setMessage(t(creating ? 'הטיפול נוסף לרשימה' : 'פרטי הטיפול עודכנו'))
      if (files.length) {
        try { await prescriptionFiles(fileAccount,item.id,{ additions: files },user.id) }
        catch { setNotice('הטיפול נשמר בענן. צירוף הקבצים נכשל, אפשר לנסות שוב בפרטי הטיפול.') }
      }
      return item
    } catch (error) {
      setNotice(error.status === 409 ? 'קיים טיפול חופף באותו מועד.' :
        error.status === 400 ? 'פרטי הטיפול אינם תקינים. בדקו את השדות והתאריכים.' :
        'לא ניתן לאמת את השמירה. רעננו את העמוד לפני ניסיון נוסף.')
      return false
    } finally { writing.current = false; setSavingPlan(false) }
  }

  async function createTreatment(values, files = []) {
    if (values.startDate !== localDate(new Date())) return false
    const treatment = await writePlan(values, true, files)
    if (!treatment) return false
    const id = treatment.id
    if (filter !== 'all') setFilter(archived(treatment, today) ? 'inactive' : 'active')
    setStockPrompt(id)
    setReturnPage('dashboard')
    onNavigate?.('treatment')
    return true
  }

  async function updateTreatment(updated) {
    if (stockKey(selectedTreatment) !== stockKey(updated)) {
      updated = { ...updated, stock: undefined }
    }
    if (filter !== 'all' && archived(selectedTreatment, today) !== archived(updated, today)) {
      setFilter(archived(updated, today) ? 'inactive' : 'active')
    }
    if (selectedTreatment.cloud && selectedTreatment.active === updated.active) {
      return Boolean(await writePlan(updated, false))
    }
    if (selectedTreatment.cloud) {
      updated = {...updated, devicePaused:!updated.active}
    }
    return commit(sharedInventory(treatments.map(item => item.id === updated.id ? updated : item)),
      updated.id, reports, lead, t('השינוי נשמר במכשיר זה בלבד'))
  }

  const menuScreen =
    screen === 'create-treatment' || screen === 'treatment'
      ? 'dashboard'
      : screen

  const displayName =
    user?.name ||
    [user?.given_name, user?.family_name].filter(Boolean).join(' ') ||
    user?.email ||
    t("משתמש")

  const avatarLetter = Array.from(displayName.trim())[0]?.toUpperCase()

  const menuItems = [
    { label: t("הטיפול שלי"), id: 'dashboard' },
    { label: t("יומן נטילה"), id: 'journal' },
    { label: t("מלאי תרופות"), id: 'inventory' },
    { label: t("לוח שנה"), id: 'calendar' },
    { label: t("היסטוריה ודוחות"), id: 'history' },
    { label: t('ארכיון טיפולים'), id: 'archive' },
    { label: t("התראות"), id: 'notifications' },
  ]


  return (
    <main inert={savingPlan} aria-busy={savingPlan} className="dashboard" dir={direction()} data-size={prefs.size} data-compact={prefs.compact}>
      <a className="skip-to-content" href="#page-title" onClick={event => {
        event.preventDefault()
        document.getElementById('page-title').focus()
      }}>{t("דילוג לתוכן")}</a>
      <aside className="dashboard-sidebar" onKeyDown={event => {
        if (event.key === 'Escape' && menuOpen) {
          setMenuOpen(false)
          event.currentTarget.querySelector('.menu-toggle').focus()
        }
      }}>
        <button type="button" className="menu-toggle" aria-label={t("תפריט")} aria-expanded={menuOpen}
          aria-controls="main-navigation" onClick={() => setMenuOpen(!menuOpen)}>
          <DashboardIcon name={menuOpen ? 'close' : 'menu'} />
        </button>
        <a className="dashboard-logo" href="#dashboard" aria-label={t("DoseMate – הטיפול שלי")}
          onClick={() => setMenuOpen(false)}><span className="nav-label">DoseMate</span></a>
        <button type="button" className="rail-toggle" aria-controls="main-navigation"
          aria-expanded={!prefs.compact} title={t(prefs.compact ? 'הרחבת התפריט' : 'צמצום התפריט')}
          aria-label={t(prefs.compact ? 'הרחבת התפריט' : 'צמצום התפריט')}
          onClick={() => changePref('compact', !prefs.compact)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m6 7 5 5-5 5m7-10 5 5-5 5"/>
          </svg>
        </button>

        <nav id="main-navigation" className={menuOpen ? 'sidebar-menu open' : 'sidebar-menu'} aria-label={t("ניווט ראשי")}>
          {menuItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`sidebar-item ${item.id === menuScreen ? 'active' : ''}`}
              aria-current={item.id === screen ? 'page' : undefined}
              title={prefs.compact ? item.label : undefined}
              aria-label={prefs.compact ? item.label + (item.id === 'notifications' && notificationCount ? ' ' + notificationCount : '') : undefined}
              onClick={() => { setMenuOpen(false); onNavigate?.(item.id) }}
            >
              <span className="sidebar-icon" aria-hidden="true">
                <DashboardIcon name={item.id} />
              </span>
              <span className="nav-label">{item.label}</span>
              {item.id === 'notifications' && notificationCount > 0 && (
                <span className="notification-count">{notificationCount}</span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      <section className="dashboard-content">
        {!ready && sync !== 'error' && ['busy','verified'].includes(connection.status) &&
          <div role="status">{t('טוען טיפולים מהענן…')}</div>}
        {!ready && (sync === 'error' || !['busy','verified'].includes(connection.status)) && <div role="status">
          {t('נתוני הענן אינם זמינים כרגע. ייתכן שמוצגים נתונים מקומיים בלבד.')}
          <button className="text-button" onClick={() => {
            setSync('loading')
            if (connection.status !== 'verified') connection.retry()
            else setReload(n => n + 1)
          }}>{t('ניסיון חוזר')}</button>
        </div>}
        {notice && <p role="alert">{t(notice)}</p>}
        {storageError && (
          <button className="text-button" onClick={() => window.location.reload()}>{t('ניסיון חוזר')}</button>
        )}
        {storageError && (
          <p role="alert">{t("האחסון המקומי אינו זמין או שהנתונים פגומים. שינויים עלולים ללכת לאיבוד ברענון.")}</p>
        )}
        <header className="dashboard-header">
          <div>
            <h1 id="page-title" tabIndex={-1}>{t(screenTitles[screen] ?? screenTitles.dashboard)}</h1>
          </div>

          <div className="user-profile">
            <Search key={screen} treatments={treatments}
              pages={[...menuItems, { id: 'create-treatment', label: t(screenTitles['create-treatment']) }]}
              onNavigate={onNavigate} onDetails={openTreatment} onOpen={() => setMenuOpen(false)} />
            <LanguagePicker compact onLanguage={onLanguage}/>
            <button className="header-bell" type="button" aria-label={t('התראות') + ' · ' + t('לא נקראו') + ' ' + notificationCount}
              onClick={() => { setMenuOpen(false); onNavigate('notifications') }}>
              <DashboardIcon name="notifications" />
              {notificationCount > 0 && <span>{notificationCount}</span>}
            </button>
            <button type="button" className="theme-toggle" aria-label={t("מצב לילה")}
              aria-pressed={dark} title={dark ? t("מעבר למצב יום") : t("מעבר למצב לילה")} onClick={toggleTheme}>
              <DashboardIcon name={dark ? 'sun' : 'moon'} />
            </button>
            <AccountMenu key={`account-${screen}`} photo={photo} letter={avatarLetter}
              onEdit={() => setProfileOpen(true)}
              onLogout={() => setLogoutOpen(true)} />
          </div>
        </header>
        <div role="status" className="feedback">{message.taken ?
          <span className="dose-saved" key={message.taken}>
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <circle cx="16" cy="16" r="15" fill="#94f3cc"/>
              <path d="m9 16 5 5 9-10" stroke="#104d42" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            {t(message.text)}
          </span> : t(message.text ?? message)}
          {message.previous && <button className="undo-last" onClick={undo}>{t('ביטול פעולה')}</button>}
        </div>
        <div aria-live="polite">
          {screen !== 'notifications' && nextReminder && (
            <button type="button" className="reminder-banner" onClick={() => onNavigate('notifications')}>
              {t("תזכורת למנה הקרובה ·")} <bdi>{nextReminder.medicine}</bdi> {t("בשעה")} <bdi>{nextReminder.time}</bdi> {t("· לכל ההתראות")}
            </button>
          )}
        </div>
        {logoutOpen && <LogoutDialog onConfirm={onLogout} onClose={() => setLogoutOpen(false)} />}
        {stockPrompt && selectedTreatment?.id === stockPrompt && (
          <Dialog title={t(selectedTreatment.stock ? 'הוספת מלאי' : 'הגדרת מלאי')}
            icon={<DashboardIcon name="inventory"/>} onClose={() => setStockPrompt(null)}>
            <div className="quick-stock dm-box">
              <strong><bdi>{selectedTreatment.medicineName}</bdi></strong>
              {selectedTreatment.stock && <span>{t('במלאי:')} {selectedTreatment.stock.quantity} <bdi>{selectedTreatment.stockUnit}</bdi></span>}
              <StockEditor item={selectedTreatment} adding={!!selectedTreatment.stock}
                cancelLabel={t('אחר כך')} onCancel={() => setStockPrompt(null)}
                onSave={async stock => {
                  if (!await saveStock(stockPrompt, stock)) return false
                  setStockPrompt(null)
                }}/>
            </div>
          </Dialog>
        )}
        {profileOpen && <ProfileDialog user={user} connection={connection} letter={avatarLetter}
          photo={photo} onPhoto={savePhoto}
          onSave={onSaveProfile} onClose={() => setProfileOpen(false)} />}
        {reporting && <DoseDialog dose={reporting}
          item={treatments.find(item => item.id === reporting.treatmentId)}
          available={!!reporting.reportedAt || dailyDoses(treatments, reports, now, new Date(reporting.date + 'T12:00')).some(dose => dose.id === reporting.id && dose.type === 'pending')}
          onConfirm={confirmDose} onClose={() => setReporting(null)} />}

        <div className="screen-view" key={screen}>
        {screen === 'archive' ? (
          <Archive treatments={treatments} today={today} onOpen={openTreatment} />
        ) : screen === 'calendar' ? (
          <Calendar now={now} treatments={treatments} reports={reports} onDetails={openTreatment} onReport={setReporting} />
        ) : screen === 'create-treatment' ? (
          <CreateTreatment
            draftKey={'dosemate:draft:' + user.id}
            treatments={treatments}
            onCancel={() => onNavigate?.('dashboard')}
            onSave={ready ? createTreatment : undefined}
          />
        ) : screen === 'treatment' ? (
          <TreatmentDetails
            key={selectedId}
            onDuplicate={createTreatment}
            fromArchive={returnPage === 'archive'}
            expired={!!selectedTreatment?.endDate && selectedTreatment.endDate < today}
            treatments={treatments}
            storageKey={fileAccount}
            cloudOwner={selectedTreatment?.cloud ? user.id : undefined}
            treatment={selectedTreatment}
            onSave={updateTreatment}
            onBack={() => onNavigate?.(returnPage)}
            onCreate={() => onNavigate?.('create-treatment')}
          />
        ) : screen === 'inventory' ? (
          <Inventory
            treatments={inventory} today={today} reports={reports}
            onCreate={() => onNavigate('create-treatment')}
            onSave={saveStock}
          />
        ) : screen === 'notifications' ? (
          <Notifications
            owner={user.id}
            alerts={alerts}
            read={read}
            onRead={markRead}
            onDismiss={keys => savePreferences({dismissed:[...new Set([...dismissed,...keys])]})}
            lead={lead}
            onLead={value => savePreferences({lead:value})}
            onReport={setReporting}
            onInventory={() => onNavigate('inventory')}
            onDetails={openTreatment}
          />
        ) : screen === 'history' ? (
          <History reports={reports} treatments={treatments} now={now} />
        ) : screen === 'journal' ? (
          <Journal treatments={treatments} reports={reports} now={now} onDetails={openTreatment} onReport={setReporting} />
        ) : (
          <>
            <Welcome user={user} now={now} treatments={treatments} reports={reports} doses={doses}>
              {upcoming && <Island key={upcoming.at} doses={next} setNow={setNow} onDetails={openTreatment} />}
            </Welcome>
            <section className="summary-cards home-summary">
              <div className="summary-card">
                <span className="summary-label">{t("מלאי נמוך")}</span>
                <strong><Count value={lowStock.length}/></strong>
                <button className="text-button" type="button" onClick={() => onNavigate('inventory')}>
                  {t("למלאי התרופות")}
                </button>
                <span className="summary-icon"><DashboardIcon name="inventory" /></span>
              </div>

              <div className="summary-card">
                <span className="summary-label">{t("טרם דווח")}</span>
                <strong><Count value={pending.length}/></strong>
                <span className="summary-icon"><DashboardIcon name="clock" /></span>
              </div>

              <div className="summary-card">
                <span className="summary-label">{t("מנה קרובה")}</span>
                <strong><bdi>{upcoming?.time ?? '—'}</bdi></strong>
                {upcoming && <span className="next-dose-info">
                  {upcoming.date !== today && <><time dir="ltr" dateTime={upcoming.date}>{upcoming.date}</time><span aria-hidden="true">·</span></>}
                  <bdi>{next.map(dose => dose.medicine).join(', ')}</bdi>
                </span>}
                <span className="summary-icon"><DashboardIcon name="journal" /></span>
              </div>
            </section>

            <section className="dashboard-panel">
              <div className="panel-header">
                <div>
                  <h2>{t("מנות להיום")}</h2>
                  <p>{now.toLocaleDateString(locale())} {t("· לפי השעה המקומית במכשיר")}</p>
                </div>

                <button
                  type="button"
                  className="text-button"
                  onClick={() => onNavigate?.('journal')}
                >
                  {t("יומן נטילה ←")}
                </button>
              </div>

              <div className="treatment-filters">
                <button aria-pressed={prefs.view === 'table'} onClick={() => changePref('view', 'table')}>{t("טבלה")}</button>
                <button aria-pressed={prefs.view === 'timeline'} onClick={() => changePref('view', 'timeline')}>{t("ציר זמן")}</button>
              </div>
              {prefs.view === 'timeline' ? <Timeline now={now} doses={doses} onDetails={openTreatment} onReport={setReporting} /> : (
              <div className="dose-table-wrapper">
                <table className="dose-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("שעה")}</th>
                      <th scope="col">{t("תרופה")}</th>
                      <th scope="col">{t("מצב")}</th>
                      <th scope="col">{t("פעולה")}</th>
                    </tr>
                  </thead>

                  <tbody>
                    {!doses.length && <tr><td colSpan={4}>{t("אין מנות מתוכננות להיום.")}</td></tr>}
                    {doses.map((dose) => (
                      <tr key={dose.id}>
                        <td data-label={t("שעה")}><bdi dir="ltr">{dose.time}</bdi></td>
                        <td data-label={t("תרופה")}><span><bdi>{dose.medicine}</bdi> · {dose.quantity} {dose.unit}<Directions ids={dose.cues}/></span></td>
                        <td data-label={t("מצב")}>
                          <span className={`dose-status ${dose.type}`}>
                            {t(dose.status)}
                          </span>
                        </td>
                        <td data-label={t("פעולה")}>
                          {dose.type === 'pending' ? (
                            <button type="button" className="report-button" onClick={() => setReporting(dose)}>
                              {t("דיווח נטילה")}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => openTreatment(dose.treatmentId)}
                            >
                              {t("פרטי טיפול")}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              )}
            </section>

            <section className="dashboard-panel treatment-panel">
              <div className="panel-header">
                <div>
                  <h2>{t("הטיפולים שלי")}</h2>
                  <p>{t("ניהול תוכניות הטיפול האישיות")}</p>
                </div>

                <button
                  type="button"
                  className="add-treatment-button"
                  onClick={() => onNavigate?.('create-treatment')}
                >
                  {t("+ הוספת טיפול")}
                </button>
              </div>

              {treatments.length === 0 && <p>{t("עדיין לא נוספו טיפולים.")}</p>}
              {treatments.length > 0 && <div className="dm-tools plan-mode">
                {[false,true].map(value => <button key={String(value)} className="text-button" aria-pressed={prefs.gallery === value}
                  onClick={() => changePref('gallery',value)}>{t(value ? 'גלריה' : 'רשימה')}</button>)}
              </div>}
              {treatments.length > 0 && (
                <div className="treatment-filters" role="group" aria-label={t("סינון טיפולים")}>
                  {Object.entries({ all: t("הכול"), active: t("פעילים"), inactive: t("לא פעילים") }).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={filter === value}
                      onClick={() => setFilter(value)}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {treatments.length > 0 && !visibleTreatments.length && (
                <p role="status">{t("אין טיפולים שמתאימים לסינון.")}</p>
              )}
              <div className={prefs.gallery ? 'plan-gallery' : 'plan-list'}>
              {visibleTreatments.map(item => (
                <div className="treatment-row" key={item.id}>
                  <div>
                    {prefs.gallery && <DashboardIcon name="journal" />}
                    <strong>{item.medicineName}</strong>
                    {item.active && archived(item, today)
                      ? <span className="treatment-status">{t('הסתיים')}</span>
                      : <TreatmentStatus active={item.active} />}
                    {!item.cloud && <small>{t('במכשיר זה בלבד')}</small>}
                    <span dir="ltr">{item.doseTimes.join(', ')}</span>
                    {prefs.gallery && <span>{item.doseQuantity} {item.stockUnit} · <Frequency plan={item}/></span>}
                  </div>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => openTreatment(item.id)}
                  >
                    {t("פתיחת טיפול")}
                  </button>
                </div>
              ))}
              </div>
            </section>
          </>
        )}
        </div>
      </section>
      {screen !== 'create-treatment' &&
        <QuickActions key={screen} plans={inventory.filter(item => item.active)}
          create={() => onNavigate('create-treatment')} saveStock={saveStock} />}
    </main>
  )
}

export default Dashboard
