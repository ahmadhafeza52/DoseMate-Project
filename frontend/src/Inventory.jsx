import { t } from './i18n'
import { useState } from 'react'
import { weekDemand, stockStatus, stockUnitLabel, stockTotal } from './inventory'
import './Inventory.css'

const labels = { unknown: 'טרם הוגדר', empty: 'אזל המלאי', low: 'מלאי נמוך', ok: 'תקין' }

export function StockEditor({ item, adding, onSave, onCancel, cancelLabel = t("ביטול") }) {
  const unit = stockUnitLabel(item.stockUnit)
  const existingTotal = stockTotal(item.stock, [], item.stockUnit) ?? item.stock?.quantity
  const [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const amount = Number(data.get('amount'))
    const quantity = adding ? Number((item.stock.quantity + amount).toPrecision(15)) : amount
    const threshold = adding ? item.stock.threshold : Number(data.get('threshold'))
    if (amount < 0 || !Number.isFinite(threshold) || threshold < 0 || !Number.isFinite(quantity) || (adding && quantity <= item.stock.quantity)) {
      setError(t("יש להזין תוספת חיובית בטווח שניתן לשמור."))
      return
    }
    const total = adding
      ? Number((existingTotal + amount).toPrecision(15))
      : existingTotal ?? Number(data.get('total') || quantity)
    if (!Number.isFinite(total) || total < quantity) {
      setError(t('הכמות הכוללת לא יכולה להיות קטנה מהכמות שנותרה.'))
      return
    }
    const version = adding || quantity === item.stock?.quantity ? item.stock?.version : crypto.randomUUID()
    if (onSave({ quantity, total, threshold, version }) === false) {
      setError(t('השמירה נכשלה'))
    }
  }

  return (
    <form className="stock-editor" onSubmit={submit}>
      <label>
        {adding ? t("כמות להוספה") : t("כמות שנותרה")} {unit && <bdi>({unit})</bdi>}
        <input name="amount" type="number" min="0" max={adding ? undefined : existingTotal} step="any" required
          defaultValue={adding ? '' : item.stock?.quantity ?? ''} />
      </label>
      {!item.stock && <label>
        {t('כמות כוללת')}
        <input name="total" type="number" min="0" step="any" placeholder={t('כמו הכמות שנותרה')} />
      </label>}
      {!adding && <label>
        {t("סף התראה")} {unit && <bdi>({unit})</bdi>}
        <input name="threshold" type="number" min="0" step="any" required
          defaultValue={item.stock?.threshold ?? 0} />
      </label>}
      <div>
        <button className="add-treatment-button" type="submit">{t("שמירה")}</button>
        <button className="text-button" type="button" onClick={onCancel}>{cancelLabel}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  )
}

export default function Inventory({ treatments, today, reports, onCreate, onSave }) {
  const [editor, setEditor] = useState(null)
  const [filter, setFilter] = useState('all')
  const shown = treatments.filter(item => filter === 'all' || (filter === 'unknown' ? !item.stock : item.active && ['low','empty'].includes(stockStatus(item.stock))))
  return (
    <section className="dashboard-panel inventory" aria-label={t("מלאי לפי תרופה")}>
      <div className="panel-header">
        <div>
          <h2>{t("מלאי לפי תרופה")}</h2>
          <p>{t("דיווח על נטילה מפחית את כמות המנה מהמלאי שהוגדר. אפשר לעדכן את הכמות גם ידנית.")}</p>
        </div>
        <button type="button" className="add-treatment-button" onClick={onCreate}>{t("+ הוספת טיפול")}</button>
      </div>
      {!treatments.length && <p>{t("הוסיפו טיפול כדי להתחיל לעקוב אחר המלאי.")}</p>}
      {!!treatments.length && <div className="treatment-filters stock-tabs">
        {Object.entries({all:'הכול',low:'מלאי נמוך',unknown:'טרם הוגדר'}).map(([id,label]) =>
          <button key={id} aria-pressed={filter===id} onClick={() => {setFilter(id);setEditor(null)}}>{t(label)}</button>)}
      </div>}
      {!!treatments.length && !shown.length && <p>{t('אין תוצאות מתאימות')}</p>}
      <div className="stock-grid">
      {shown.map(item => {
        const status = stockStatus(item.stock)
        const demand = weekDemand(item,reports,today)
        return (
          <article data-state={status} className="stock-item" key={item.id}>
            <header>
              <div className="stock-title">
                <h3><bdi>{item.medicineName}</bdi></h3>
                <span className={`stock-badge ${status}`}>{t(labels[status])}</span>
              </div>
              <p className="stock-context">
                <span>{item.active ? t('טיפולים פעילים') + ' · ' + item.plans.length : t('טיפול לא פעיל')}</span>
                {stockUnitLabel(item.stockUnit) && <bdi>{stockUnitLabel(item.stockUnit)}</bdi>}
              </p>
            </header>
            <dl>
              <div>
                <dt>{t("במלאי")}</dt>
                <dd className="stock-level" dir="ltr">
                  {item.stock?.quantity ?? '—'}
                  {item.stock?.total > 0 && <>
                    <span className="stock-total">/{item.stock.total}</span>
                    <span className="stock-track" aria-hidden="true">
                      <span style={{width: (100 * item.stock.quantity / item.stock.total) + '%'}}/>
                    </span>
                  </>}
                </dd>
              </div>
              <div><dt>{t("סף התראה")}</dt><dd dir="ltr">{item.stock?.threshold ?? '—'}</dd></div>
              <div><dt>{t("נדרש ל־7 ימים")}</dt><dd dir="ltr">{demand}</dd></div>
            </dl>
            {editor?.id === item.id ? (
              <StockEditor item={item} adding={editor.adding}
                onCancel={() => setEditor(null)}
                onSave={stock => { if (onSave(item.id, stock) === false) return false; setEditor(null) }} />
            ) : (
              <footer>
                <button type="button" className="add-treatment-button"
                  onClick={() => setEditor({ id: item.id, adding: !!item.stock })}>
                  <span aria-hidden="true">＋</span> {item.stock ? t("הוספת כמות") : t("הגדרת מלאי")}
                </button>
                {item.stock && <button type="button" className="text-button"
                  onClick={() => setEditor({ id: item.id, adding: false })}>{t("עריכת מלאי")}</button>}
              </footer>
            )}
          </article>
        )
      })}
      </div>
      {!!treatments.length && <p>{t('הכמות הנדרשת כוללת מנות שטרם דווחו מהיום ובששת הימים הבאים, בכל הטיפולים החולקים את המלאי.')}</p>}
    </section>
  )
}
