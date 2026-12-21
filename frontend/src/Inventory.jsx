import { t } from './i18n'
import { useState } from 'react'
import { weekDemand, stockStatus } from './inventory'
import './Inventory.css'

const labels = { unknown: 'טרם הוגדר', empty: 'אזל המלאי', low: 'מלאי נמוך', ok: 'תקין' }

export function StockEditor({ item, adding, onSave, onCancel, cancelLabel = t("ביטול") }) {
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const amount = Number(data.get('amount'))
    const quantity = adding ? Number((item.stock.quantity + amount).toPrecision(15)) : amount
    if (amount < 0 || !Number.isFinite(Number(data.get('threshold'))) || Number(data.get('threshold')) < 0 || !Number.isFinite(quantity) || (adding && quantity <= item.stock.quantity)) {
      setError(t("יש להזין תוספת חיובית בטווח שניתן לשמור."))
      return
    }
    const version = adding || quantity === item.stock?.quantity ? item.stock?.version : crypto.randomUUID()
    if ((await onSave({ quantity, addition:adding ? amount : undefined, threshold: Number(data.get('threshold')), version })) === false) {
      setError(t('השמירה נכשלה'))
    }
  }

  return (
    <form className="stock-editor" onSubmit={submit}>
      {item.cloud && item.stock && !item.stock.inventoryId && <p role="status">{t('השמירה תעביר את יתרת המלאי המקומית לענן.')}</p>}
      <label>
        {adding ? t("כמות להוספה") : t("כמות נוכחית")} ({item.stockUnit})
        <input name="amount" type="number" min="0" step="any" required
          defaultValue={adding ? '' : item.stock?.quantity ?? ''} />
      </label>
      <label>
        {t("סף מלאי נמוך (")}{item.stockUnit})
        <input name="threshold" type="number" min="0" step="any" required
          defaultValue={item.stock?.threshold ?? 0} />
      </label>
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
              <h3><bdi>{item.medicineName}</bdi>{!item.active && t("· טיפול לא פעיל")}</h3>
              <span className={`stock-badge ${status}`}>{t(labels[status])}</span>
            </header>
            <p className="stock-context"><bdi>{item.stockUnit}</bdi> · {t('טיפולים פעילים')} {item.plans.length}</p>
            <dl>
              <div><dt>{t("במלאי")}</dt><dd>{item.stock ? `${item.stock.quantity} ${item.stockUnit}` : '—'}</dd></div>
              <div><dt>{t("סף התראה")}</dt><dd>{item.stock ? `${item.stock.threshold} ${item.stockUnit}` : '—'}</dd></div>
              <div><dt>{t("נדרש ל־7 ימים")}</dt><dd>{demand}</dd></div>
            </dl>
            {editor?.id === item.id ? (
              <StockEditor item={item} adding={editor.adding}
                onCancel={() => setEditor(null)}
                onSave={async stock => { if (!await onSave(item.id, stock)) return false; setEditor(null) }} />
            ) : (
              <footer>
                <button type="button" className="add-treatment-button"
                  onClick={() => setEditor({ id: item.id, adding: !!item.stock })}>
                  {item.stock ? t("הוספת מלאי") : t("הגדרת מלאי")}
                </button>
                {item.stock && <button type="button" className="text-button"
                  onClick={() => setEditor({ id: item.id, adding: false })}>{t("עדכון כמות וסף")}</button>}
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
