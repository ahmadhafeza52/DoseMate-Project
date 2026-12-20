import { stockUnitLabel } from './inventory.js'
import { useEffect, useRef, useState } from 'react'
import { Dialog } from './DashboardDialogs'
import DashboardIcon from './DashboardIcon'
import { StockEditor } from './Inventory.jsx'
import { t } from './i18n'

export function Count({ value }) {
  const node = useRef(null)
  useEffect(() => {
    const el = node.current
    el.textContent = String(value)
    if (!value || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame
    const start = performance.now()
    function update(time) {
      const portion = Math.min(1, Math.max(0,(time-start)/600))
      el.textContent = String(Math.floor(value * (1 - (1-portion)**3)))
      if (portion < 1) frame = requestAnimationFrame(update)
    }
    update(start)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <><span ref={node} aria-hidden="true">{value}</span><span className="count-label">{value}</span></>
}

export default function QuickActions({ plans, create, saveStock }) {
  const [menu, setMenu] = useState(false)
  const [dialog, show] = useState('')
  const [index, choose] = useState(0)
  const box = useRef(null)
  const trigger = useRef(null)
  const item = plans[index]
  useEffect(() => {
    if (!menu) return
    const outside = event => { if (!box.current.contains(event.target)) setMenu(false) }
    document.addEventListener('pointerdown',outside)
    return () => document.removeEventListener('pointerdown',outside)
  },[menu])
  function launch(action) {
    setMenu(false)
    trigger.current.focus()
    if (action === 'create-treatment') create()
    else { choose(0); show(action) }
  }
  const labels = { 'create-treatment':'הוספת טיפול', inventory:'הוספת מלאי' }
  return <>
    <div ref={box} className="quick-actions"
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(false) }}
      onKeyDown={e => { if (e.key === 'Escape') { setMenu(false); trigger.current.focus() } }}>
      <button ref={trigger} className="quick-trigger" aria-expanded={menu} aria-label={t('פעולות מהירות')}
        onClick={() => setMenu(!menu)}><DashboardIcon name="create-treatment"/></button>
      {menu && <div className="quick-list">
        {Object.entries(labels).map(([id,label]) => <button key={id} onClick={() => launch(id)}>
          <DashboardIcon name={id}/>{t(label)}
        </button>)}
      </div>}
    </div>
    {dialog && <Dialog title={t(labels[dialog])} onClose={() => show('')}>
      {!item ? <div className="dm-box"><p>{t('הוסיפו טיפול כדי להתחיל לעקוב אחר המלאי.')}</p>
          <button className="add-treatment-button" onClick={create}>{t('הוספת טיפול')}</button></div> :
          <div className="quick-stock dm-box">
            <label>{t('תרופה')}
              <select value={index} onChange={e => choose(Number(e.target.value))}>
                {plans.map((plan,i) => <option value={i} key={plan.id}>{plan.medicineName} · {stockUnitLabel(plan.stockUnit)}</option>)}
              </select>
            </label>
            <StockEditor key={item.id} item={item} adding={!!item.stock}
              onSave={stock => { saveStock(item.id,stock); show('') }} onCancel={() => show('')}/>
          </div>}
    </Dialog>}
  </>
}
