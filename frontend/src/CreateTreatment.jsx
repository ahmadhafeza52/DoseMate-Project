import PrescriptionPicker, { RenewalFields } from './PrescriptionPicker'
import { conflicts, suggestions, stockUnitLabel } from './inventory.js'
import { localDate } from './dailyDoses.js'
import { cues } from './recurrence.js'
import { Directions } from './Directions'
import { t } from './i18n'
import { duplicateName } from './activity'
import { useEffect, useState } from 'react'

const weekdays = [
  { id: 'sun', label: 'א׳' },
  { id: 'mon', label: 'ב׳' },
  { id: 'tue', label: 'ג׳' },
  { id: 'wed', label: 'ד׳' },
  { id: 'thu', label: 'ה׳' },
  { id: 'fri', label: 'ו׳' },
  { id: 'sat', label: 'ש׳' },
]

function draftStore() {
  return import.meta.env.DEV ? localStorage : sessionStorage
}

function CreateTreatment({ draftKey, ...props }) {
  const [draft, reset] = useState(() => {
    if (!draftKey) return null
    try {
      const data = JSON.parse(draftStore().getItem(draftKey))
      if (Array.isArray(data?.doseTimes) && data.doseTimes.length && Array.isArray(data.weekdays)) return data
    } catch { return null }
    return null
  })
  const [version, remount] = useState(0)
  const [status, notify] = useState(draft ? 'הטיוטה שוחזרה' : '')
  function clear() {
    try {
      draftStore().removeItem(draftKey)
      reset(null)
      remount(version + 1)
      notify('')
    } catch { notify('השמירה נכשלה') }
  }
  function capture(form, override = {}) {
    if (!draftKey) return
    const data = new FormData(form)
    const values = Object.fromEntries(data)
    values.cues = data.getAll('cues')
    values.doseTimes = data.getAll('doseTimes')
    values.weekdays = weekdays.filter(day => data.getAll('weekdays').includes(day.id)).map(day => day.label)
    try {
      draftStore().setItem(draftKey, JSON.stringify({ ...values, ...override }))
      notify('הטיוטה נשמרה בדפדפן')
    } catch { notify('השמירה נכשלה') }
  }
  return <TreatmentForm key={version} {...props} treatment={props.treatment ?? draft}
    capture={capture} status={status} clear={clear} onSave={props.onSave && (async (values, files) => {
      const saved = await props.onSave(values, files)
      if (saved !== false && draftKey) clear()
      return saved
    })}/>
}

function TreatmentForm({ treatment, onCancel, onSave, treatments = [], duplicating = false, searchCatalog, capture, status, clear }) {
  const editing = treatment?.id != null && !duplicating
  const [attachments, attach] = useState([])
  const [expiry, setExpiry] = useState(treatment?.rxExpiry ?? '')
  const [saving, setSaving] = useState(false)
  const cycle = editing ? treatment.cycle || 'weekly' : 'weekly'
  const [choice, highlight] = useState(-1)
  const useDays = cycle === 'weekly' || cycle === 'alternate'
  const [name, setName] = useState(treatment?.medicineName ?? '')
  const [search, setSearch] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const query = name.trim()
  const duplicate = duplicateName(treatments, name, treatment?.id)
  useEffect(() => {
    if (!search || !searchCatalog || !query) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const names = await searchCatalog(query, controller.signal)
        if (!controller.signal.aborted) setResult({ query, names:names.filter(value => typeof value === 'string') })
      } catch {
        if (!controller.signal.aborted) setResult({ query, names:[], failed:true })
      }
    }, 250)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, search, searchCatalog])
  const [timeIds, setTimeIds] = useState(() =>
    treatment?.doseTimes.map((_, index) => index) ?? [0]
  )
  const [nextTimeId, setNextTimeId] = useState(timeIds.length)
  const today = localDate(new Date())
  const startDate = editing ? treatment.startDate : today
  const matches = suggestions(treatments, query, result?.query === query ? result.names : [])
  const expanded = search && !!query && !!matches.length
  function choose(value, form) {
    setName(value)
    setSearch(false)
    highlight(-1)
    capture(form,{medicineName:value})
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!onSave || saving) return
    const data = new FormData(event.currentTarget)
    const selectedDays = data.getAll('weekdays')
    const times = data.getAll('doseTimes')
    if (Number(data.get('doseQuantity')) <= 0) return setError(t("הכמות למנה חייבת להיות גדולה מאפס."))
    if (!name.trim() || !data.get('stockUnit').trim()) return setError(t("יש למלא שם תרופה ויחידת מלאי."))
    if (!stockUnitLabel(data.get('stockUnit')) && (!editing || data.get('stockUnit') !== treatment.stockUnit)) {
      return setError(t('יחידת המלאי צריכה להתחיל באות, למשל טבליות או מ״ל.'))
    }
    if (useDays && !selectedDays.length) return setError(t("יש לבחור לפחות יום נטילה אחד."))
    if (new Set(times).size !== times.length) return setError(t("יש לבחור שעות נטילה שונות זו מזו."))
    if (!editing && (startDate !== localDate(new Date()) || data.get('startDate') !== startDate)) {
      return setError(t('תאריך ההתחלה חייב להיות היום. בדקו שוב את התאריכים.'))
    }
    const plan = {
      ...(editing ? treatment : {}),
      cycle, cues:data.getAll('cues'),
      medicineName: name.trim(),
      instructions: data.get('instructions'),
      note: data.get('note').trim(),
      doseQuantity: Number(data.get('doseQuantity')),
      stockUnit: data.get('stockUnit').trim(),
      weekdays: (useDays ? weekdays.filter(day => selectedDays.includes(day.id)) : weekdays).map(day => day.label),
      doseTimes: times.sort(),
      startDate,
      endDate: data.get('endDate'),
    }
    if ((!editing || plan.active) && conflicts(treatments,plan,today)) {
      return setError(t('כבר קיימת מנה של אותה תרופה באותה שעה ובאותו יום. בדקו את הטיפול הקיים.'))
    }
    if (!editing && expiry) plan.renewal = { expiry, advance:Number(data.get('rxAdvance')) }
    setSaving(true)
    setError('')
    try {
      if (await onSave(plan, attachments) === false) setError(t('השמירה נכשלה'))
    } catch {
      setError(t('עדכון המרשמים נכשל. בדקו את הרשאות האחסון ואת המקום הפנוי בדפדפן.'))
    } finally { setSaving(false) }
  }

  function addTime(event) {
    const form = event.currentTarget.form
    capture(form, { doseTimes:[...new FormData(form).getAll('doseTimes'),''] })
    setTimeIds((current) => [...current, nextTimeId])
    setNextTimeId((current) => current + 1)
  }

  function removeTime(id, form) {
    capture(form, { doseTimes:new FormData(form).getAll('doseTimes').filter((_,i) => timeIds[i] !== id) })
    setTimeIds((current) => current.filter((timeId) => timeId !== id))
  }

  return (
    <section className="dashboard-panel" aria-labelledby="treatment-form-title">
      <div className="panel-header">
        <h2 id="treatment-form-title">{duplicating ? t('שכפול טיפול') : t("תוכנית טיפול | הוספה או עריכה")}</h2>
      </div>

      <form className="treatment-form" onSubmit={handleSubmit} onChange={e => capture(e.currentTarget)}>
        {status && <div className="dm-tools draft-state">
          <span role="status">{t(status)}</span>
          <button type="button" className="text-button" disabled={saving} onClick={clear}>{t('מחיקת טיוטה')}</button>
        </div>}
        <p>{import.meta.env.DEV ? t('הנתונים נשמרים בדפדפן זה בלבד, גם לאחר התנתקות.') : t('השמירה זמנית. רענון הדף או יציאה מהחשבון ימחקו את השינויים.')}</p>
        {duplicating && <p>{t('בדקו את הימים והשעות לפני השמירה. דיווחים, מרשמים והערות אישיות אינם מועתקים.')}</p>}
        {treatment?.stock && <p>{t('שינוי שם או יחידת מלאי ישנה את שיוך הטיפול למלאי.')}</p>}
        <div className="form-group medicine-entry" onBlur={e => {
          if (!e.currentTarget.contains(e.relatedTarget)) setSearch(false)
        }}>
          <label htmlFor="medicine-name">{t("שם תרופה — ניתן גם להזין ידנית")}</label>
          <input id="medicine-name" name="medicineName" value={name} required autoComplete="off"
            role="combobox" aria-autocomplete="list" aria-expanded={expanded} aria-controls="medicine-list"
            aria-activedescendant={expanded && matches[choice] ? 'medicine-'+choice : undefined}
            onFocus={() => setSearch(true)}
            onChange={e => {setName(e.target.value); setSearch(true); highlight(-1)}}
            onKeyDown={e => {
              if (e.key === 'Escape') setSearch(false)
              if (matches.length && ['ArrowDown','ArrowUp'].includes(e.key)) {
                e.preventDefault()
                setSearch(true)
                highlight(e.key === 'ArrowDown' ? (choice+1)%matches.length : choice<=0 ? matches.length-1 : choice-1)
              }
              if (expanded && e.key === 'Enter' && matches[choice]) {
                e.preventDefault()
                choose(matches[choice],e.currentTarget.form)
              }
            }}/>
          <div id="medicine-list" role="listbox" aria-label={t('שם תרופה')} hidden={!expanded}>
            {matches.map((value,i) => <button type="button" role="option" key={value} id={'medicine-'+i}
              tabIndex={-1} aria-selected={i===choice} onMouseDown={e => e.preventDefault()}
              onClick={e => choose(value,e.currentTarget.form)}>{value}</button>)}
          </div>
          {search && result?.failed && query===result.query && <small>{t('הקטלוג אינו זמין. ניתן להמשיך בהזנה ידנית.')}</small>}
          {duplicate && <p className="duplicate-notice" role="status">{t('טיפולים באותו שם ובאותה יחידה חולקים מלאי אחד.')}</p>}
        </div>

        <div className="form-group">
          <label htmlFor="instructions">{t("הוראות כפי שניתנו במרשם")}</label>
          <textarea id="instructions" name="instructions" rows={3} defaultValue={treatment?.instructions} />
        </div>
        <div className="form-group">
          <label htmlFor="treatment-note">{t("הערה אישית לטיפול")}</label>
          <textarea id="treatment-note" name="note" dir="auto" rows={2} maxLength={500} defaultValue={treatment?.note} />
        </div>

        <div className="summary-cards">
          <div className="form-group">
            <label htmlFor="dose-quantity">{t("כמות למנה ביחידות מלאי")}</label>
            <input
              id="dose-quantity"
              name="doseQuantity"
              defaultValue={treatment?.doseQuantity}
              type="number"
              step="any"
              required
              onChange={(event) => {
                const input = event.currentTarget
                input.setCustomValidity(
                  input.value !== '' && input.valueAsNumber <= 0
                    ? t("הכמות למנה חייבת להיות גדולה מאפס.")
                    : ''
                )
              }}
            />
          </div>

          <div className="form-group">
            <label htmlFor="stock-unit">{t("יחידת מלאי")}</label>
            <input id="stock-unit" name="stockUnit" type="text" placeholder={t("למשל טבליות או מ״ל")} defaultValue={treatment?.stockUnit} required />
          </div>
        </div>

        <fieldset className="form-group">
          <legend>{t('סמלי הנחיות לפי המרשם')}</legend>
          <div className="dm-tools">{Object.keys(cues).map(id => <label key={id}>
            <input type="checkbox" name="cues" value={id} defaultChecked={treatment?.cues?.includes(id)}/>
            <Directions ids={[id]}/>
          </label>)}</div>
        </fieldset>
        <fieldset className="form-group" hidden={!useDays}>
          <legend>{t("ימי נטילה")}</legend>
          <div className="weekday-options">
            {weekdays.map(day => (
              <label key={day.id}>
                <input type="checkbox" name="weekdays" value={day.id}
                  defaultChecked={treatment?.weekdays.includes(day.label)} />
                {t(day.label)}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="form-group">
          <legend>{t("שעות נטילה")}</legend>
          {timeIds.map((id, index) => (
            <div key={id}>
              <label htmlFor={`dose-time-${id}`}>{t("שעה")} {index + 1}</label>
              <input
                id={`dose-time-${id}`}
                name="doseTimes"
                defaultValue={treatment?.doseTimes[id]}
                type="time"
                required
              />

              {timeIds.length > 1 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={e => removeTime(id,e.currentTarget.form)}
                >
                  {t("הסרת שעה")} {index + 1}
                </button>
              )}
            </div>
          ))}

          <button type="button" className="text-button" onClick={addTime}>
            {t("הוספת שעה")}
          </button>
        </fieldset>

        <div className="summary-cards">
          <div className="form-group">
            <label htmlFor="start-date">{t("תאריך התחלה")}</label>
            <input
              id="start-date"
              name="startDate"
              type="date"
              value={startDate}
              readOnly min={startDate} max={startDate}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="end-date">{t("תאריך סיום")}</label>
            <input
              id="end-date"
              name="endDate"
              defaultValue={treatment?.endDate >= startDate ? treatment.endDate : ''}
              type="date"
              min={startDate || undefined}
            />
          </div>
        </div>

        {!editing && <fieldset className="form-group rx-section" disabled={saving}>
          <legend>{t('מרשם (אופציונלי)')}</legend>
          <PrescriptionPicker files={attachments} onChange={attach} disabled={saving}/>
          <small>{t('הקבצים יצורפו בשמירת הטיפול ואינם נשמרים בטיוטה.')}</small>
          <RenewalFields expiry={expiry} setExpiry={setExpiry} advance={treatment?.rxAdvance} min={today}/>
        </fieldset>}

        {error && <p role="alert">{error}</p>}
        <div className="panel-header">
          <button
            type="submit"
            className="add-treatment-button"
            disabled={!onSave || saving}
          >
            {saving ? t("עדכון מרשמים…") : t("שמירת טיפול")}
          </button>

          <button type="button" className="text-button" disabled={saving} onClick={onCancel}>
            {t("ביטול")}
          </button>

        </div>

      </form>
    </section>
  )
}

export default CreateTreatment
