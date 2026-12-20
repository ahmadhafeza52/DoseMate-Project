import { useRef, useState } from 'react'
import { t } from './i18n'

const formats = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']

export default function PrescriptionPicker({ files, onChange, disabled }) {
  const input = useRef(null)
  const [dragging, drag] = useState(false)
  const [invalid, warn] = useState(false)

  function add(list) {
    if (disabled || !list.length) return
    const additions = Array.from(list)
    if (additions.some(file => !file.size || !formats.includes(file.type))) {
      warn(true)
      return
    }
    warn(false)
    const unique = new Map([...files,...additions].map(file => [
      JSON.stringify([file.name,file.size,file.lastModified]),file
    ]))
    onChange([...unique.values()])
  }

  return <div className="rx-picker">
    <input hidden multiple type="file" ref={input} accept={formats.join(',')}
      onChange={e => { add(e.target.files); e.target.value = '' }}/>
    <button type="button" className="rx-drop" disabled={disabled} data-drag={dragging}
      onClick={() => input.current.click()}
      onDragOver={e => { e.preventDefault(); drag(true) }}
      onDragLeave={() => drag(false)}
      onDrop={e => { e.preventDefault(); drag(false); add(e.dataTransfer.files) }}>
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
        <path d="M12 16V3m-6 6 6-6 6 6M3 14v5q0 2 2 2h14q2 0 2-2v-5"/>
      </svg>
      <strong>{t('גרירת קבצים לכאן או לחיצה לבחירה')}</strong>
      <small dir="ltr">PDF · JPG · PNG · WebP</small>
    </button>
    {invalid && <p role="alert">{t('לא נוספו קבצים. יש לבחור קובצי PDF, JPG, PNG או WebP שאינם ריקים.')}</p>}
    <div aria-live="polite">{files.map((file,i) => <div className="rx-file" key={i}>
      <bdi>{file.name}</bdi>
      <button type="button" className="text-button" disabled={disabled}
        aria-label={t('הסרת קובץ')+' '+file.name}
        onClick={() => onChange(files.filter(f => f !== file))}>{t('הסרת קובץ')}</button>
    </div>)}</div>
  </div>
}

export function RenewalFields({ expiry, setExpiry, advance = 7, min }) {
  return <>
    <div className="rx-dates">
      <label>{t('תוקף המרשם')}
        <input type="date" name="rxExpiry" value={expiry} min={min} onChange={e => setExpiry(e.target.value)}/>
      </label>
      <label>{t('תזכורת לחידוש מרשם')}
        <select name="rxAdvance" disabled={!expiry} defaultValue={advance}>
          {[1,3,7,14,30].map(n => <option key={n} value={n}>{n} {t('ימים מראש')}</option>)}
        </select>
      </label>
    </div>
    <small>{t('הזנת תאריך תפעיל תזכורת במרכז ההתראות באתר.')}</small>
  </>
}
