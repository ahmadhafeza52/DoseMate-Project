import { stockUnitLabel } from './inventory.js'
import { useState } from 'react'
import { direction, locale, t } from './i18n'

async function createPdf(rows, range) {
  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  // Draw with the browser's shaping engine so Hebrew and Arabic remain legible.
  const canvas = document.createElement('canvas')
  canvas.width = 1190
  canvas.height = 1684
  const ctx = canvas.getContext('2d')
  ctx.direction = direction()
  ctx.textAlign = 'center'
  for (let start = 0; start < rows.length; start += 20) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0,0,1190,1684)
    ctx.fillStyle = '#11385b'
    ctx.font = 'bold 36px Arial'
    ctx.fillText('DoseMate · ' + t('דוח נטילות'),595,80)
    ctx.font = '24px Arial'
    ctx.fillText(range,595,130,1080)
    const cells = (values, index) => {
      const y = 160 + 68 * index
      ctx.fillStyle = index === 0 ? '#16599d' : index % 2 ? '#f1f6fc' : '#ffffff'
      ctx.fillRect(45,y,1100,68)
      ctx.fillStyle = index === 0 ? '#ffffff' : '#17304d'
      let left = 45
      values.forEach((value,i) => {
        const width = [180,240,155,100,235,190][i]
        const x = left + width/2
        ctx.fillText(value,ctx.direction === 'rtl' ? 1190-x : x,y+43,width-16)
        left += width
      })
    }
    cells(['תאריך','תרופה','כמות','שעה','דיווח','מצב'].map(t),0)
    rows.slice(start,start+20).forEach((row,i) => cells([
      row.date,row.medicine,row.quantity+' '+stockUnitLabel(row.unit),row.time,
      row.reportedAt ? new Date(row.reportedAt).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'}) : '—',
      [t(row.status), row.reason].filter(Boolean).join(' · '),
    ],i+1))
    ctx.fillText(String(start/20+1),595,1635)
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',0.95))
    const image = await pdf.embedJpg(await blob.arrayBuffer())
    pdf.addPage([595,842]).drawImage(image,{ width:595, height:842 })
  }
  return new Blob([await pdf.save()],{type:'application/pdf'})
}

export default function ReportPdf({ rows, range }) {
  const [state, set] = useState('')
  async function download() {
    set('busy')
    try {
      const url = URL.createObjectURL(await createPdf(rows, range))
      const link = document.createElement('a')
      link.href = url
      link.download = 'DoseMate.pdf'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      set('')
    } catch {
      set('error')
    }
  }
  return <div className="dm-tools" aria-live="polite">
    <button type="button" className="add-treatment-button" disabled={!rows.length || state === 'busy'} onClick={download}>
      {state === 'busy' ? t('הדוח בהכנה…') : t('הורדת דוח PDF')}
    </button>
    {state === 'error' && <span role="alert">{t('יצירת הקובץ נכשלה. נסו שוב.')}</span>}
  </div>
}
